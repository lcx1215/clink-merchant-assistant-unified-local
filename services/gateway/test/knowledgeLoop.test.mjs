import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateKnowledgeLoopCompletion,
  knowledgeLoopEvidence
} from '../src/runtime/modelProviders/knowledgeLoop.mjs';
import {
  knowledgeToolLoopContract
} from '../src/runtime/modelProviders/knowledgeTools.mjs';

const config = {
  assistant: {
    confidenceThreshold: 0.68
  }
};

test('knowledge loop accepts a direct reliable answer without extra tools', () => {
  const decision = evaluateKnowledgeLoopCompletion({
    config,
    query: query('怎么提现？'),
    grounding: grounding(),
    text: structuredAnswer({
      reply: '进入余额页面，确认可用余额和已验证银行账户后发起提现。'
    })
  });

  assert.equal(decision.retry, false);
  assert.equal(decision.exhausted, false);
});

test('knowledge loop retries generic Chinese and English failures with search', () => {
  for (const reply of [
    '当前模型暂时无法生成可靠回答，请稍后重试。',
    'Unable to provide a reliable answer. Try again later.'
  ]) {
    const decision = evaluateKnowledgeLoopCompletion({
      config,
      query: query('How do payouts work?'),
      grounding: grounding({ message: 'How do payouts work?' }),
      text: structuredAnswer({ reply }),
      toolsAvailable: true
    });

    assert.equal(decision.retry, true, reply);
    assert.equal(decision.reason, 'generic_knowledge_failure', reply);
    assert.equal(decision.tool, 'search_knowledge', reply);
  }
});

test('knowledge loop progresses from search to exact document, Skill, and refined search', () => {
  const base = {
    config,
    query: query('怎么接入支付？'),
    grounding: grounding(),
    text: structuredAnswer({
      reply: '当前模型暂时无法生成可靠回答，请稍后重试。'
    })
  };

  assert.equal(evaluateKnowledgeLoopCompletion({
    ...base,
    toolTrace: {
      receipts: [{ name: 'search_knowledge' }],
      search_document_ids: ['docs-checkout']
    }
  }).tool, 'load_knowledge_document');

  assert.equal(evaluateKnowledgeLoopCompletion({
    ...base,
    toolTrace: {
      receipts: [
        { name: 'search_knowledge' },
        { name: 'load_knowledge_document' }
      ],
      search_document_ids: ['docs-checkout']
    }
  }).tool, 'load_skill');

  assert.equal(evaluateKnowledgeLoopCompletion({
    ...base,
    toolTrace: {
      receipts: [
        { name: 'search_knowledge' },
        { name: 'load_knowledge_document' },
        { name: 'load_skill' }
      ],
      search_document_ids: ['docs-checkout']
    }
  }).tool, 'search_knowledge');
});

test('knowledge loop requires a valid public citation id for strong or tool evidence', () => {
  const publicDocument = {
    id: 'docs-payout',
    title: 'Payout',
    content: 'Withdraw available funds to a verified bank account.',
    source: 'product_documentation',
    visibility: 'customer',
    url: 'https://docs.example.com/cn/finance/payout'
  };
  const strongGrounding = grounding({
    knowledge: [publicDocument],
    retrieval: {
      strong_message_grounded_count: 1,
      strong_message_grounded: true
    }
  });
  const evidence = knowledgeLoopEvidence(strongGrounding, []);

  const missing = evaluateKnowledgeLoopCompletion({
    config,
    query: query('提现的基本信息'),
    grounding: strongGrounding,
    publicEvidence: evidence,
    text: structuredAnswer({
      reply: '提现会把可用余额转到已验证银行账户。',
      citation_ids: []
    })
  });
  const invalid = evaluateKnowledgeLoopCompletion({
    config,
    query: query('提现的基本信息'),
    grounding: strongGrounding,
    publicEvidence: evidence,
    text: structuredAnswer({
      reply: '提现会把可用余额转到已验证银行账户。',
      citation_ids: ['unrelated-document']
    })
  });
  const valid = evaluateKnowledgeLoopCompletion({
    config,
    query: query('提现的基本信息'),
    grounding: strongGrounding,
    publicEvidence: evidence,
    text: structuredAnswer({
      reply: '提现会把可用余额转到已验证银行账户。',
      citation_ids: ['docs-payout']
    })
  });
  const validDocumentAlias = evaluateKnowledgeLoopCompletion({
    config,
    query: query('提现的基本信息'),
    grounding: strongGrounding,
    publicEvidence: [{
      ...publicDocument,
      document_id: 'docs-payout-1',
      canonical_id: 'docs-payout'
    }],
    text: structuredAnswer({
      reply: '提现会把可用余额转到已验证银行账户。',
      citation_ids: ['docs-payout-1']
    })
  });

  assert.equal(missing.reason, 'direct_public_citation_missing');
  assert.equal(invalid.reason, 'direct_public_citation_missing');
  assert.equal(valid.retry, false);
  assert.equal(validDocumentAlias.retry, false);
});

test('knowledge loop degrades only when tools or bounded recovery budget are unavailable', () => {
  const base = {
    config,
    query: query('怎么接入支付？'),
    grounding: grounding(),
    text: structuredAnswer({
      reply: '当前模型暂时无法生成可靠回答，请稍后重试。'
    })
  };
  const noTools = evaluateKnowledgeLoopCompletion({
    ...base,
    toolsAvailable: false
  });
  const roundExhausted = evaluateKnowledgeLoopCompletion({
    ...base,
    requestIndex: 3
  });
  const callsExhausted = evaluateKnowledgeLoopCompletion({
    ...base,
    toolCalls: 8
  });

  assert.equal(noTools.exhausted, true);
  assert.equal(roundExhausted.exhausted, true);
  assert.equal(callsExhausted.exhausted, true);
});

test('knowledge loop preserves human, execution, security, and existing handoff boundaries', () => {
  for (const item of [
    { intent: 'human_request', reason: 'explicit_human_request' },
    { intent: 'operator_action_request', reason: 'agent_execution_not_authorized' },
    { intent: 'security', reason: 'sensitive_or_high_risk' },
    { intent: 'general_support', reason: 'account_specific_state_required' }
  ]) {
    const contract = knowledgeToolLoopContract(query('怎么处理？'), grounding({
      intent: item.intent,
      handoff: true,
      escalationReason: item.reason
    }));
    assert.equal(contract.eligible, false, item.reason);
    assert.equal(contract.active, false, item.reason);
  }
});

test('knowledge-missing handoff can recover while strong noun-phrase topics remain eligible', () => {
  const missingKnowledge = knowledgeToolLoopContract(
    query('POST /checkout/sessions'),
    grounding({
      handoff: true,
      escalationReason: 'required_knowledge_missing',
      retrieval: {
        api_operation_query: true,
        exact_api_operation_found: false
      }
    })
  );
  const strongTopic = knowledgeToolLoopContract(
    query('提现的基本信息'),
    grounding({
      retrieval: {
        strong_message_grounded_count: 1,
        strong_message_grounded: true
      }
    })
  );

  assert.equal(missingKnowledge.active, true);
  assert.equal(strongTopic.active, true);
});

function query(message) {
  return {
    message
  };
}

function grounding({
  message = '怎么提现？',
  intent = 'general_support',
  handoff = false,
  escalationReason = '',
  knowledge = [],
  retrieval = {}
} = {}) {
  return {
    message,
    detection: { intent, confidence: 0.72 },
    handoff,
    support_escalation: {
      recommended: handoff,
      reason: escalationReason || (handoff ? 'account_specific_state_required' : 'not_required')
    },
    knowledge,
    knowledge_retrieval: {
      selected_count: knowledge.length,
      strong_message_grounded_count: 0,
      strong_message_grounded: false,
      ...retrieval
    }
  };
}

function structuredAnswer({
  reply,
  confidence = 0.9,
  needs_handoff = false,
  citation_ids = [],
  handoff_reason = ''
}) {
  return JSON.stringify({
    reply,
    confidence,
    needs_handoff,
    citation_ids,
    handoff_reason
  });
}
