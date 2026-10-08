export function selectResponseStrategy({
  detection = {},
  knowledge = []
} = {}) {
  const actionRequested = detection.intent === 'operator_action_request';

  return {
    answer_mode: 'open_answer',
    action_requested: actionRequested,
    knowledge_specificity: knowledge.length > 0 ? 'retrieved' : 'none',
    effective_intent: detection.intent || 'general_support'
  };
}
