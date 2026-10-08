import { sanitizeContextText } from '../../agent/contextAudit.mjs';
import { isCustomerVisibleKnowledge as hasCustomerVisibility } from '../../agent/knowledgeVisibility.mjs';

export const LOCAL_SUPPORT_MODEL_ID = 'local-knowledge.v1';

export function createLocalSupportModel() {
  return Object.freeze({
    id: LOCAL_SUPPORT_MODEL_ID,
    type: 'knowledge-excerpt',
    infer({ message = '', knowledge = [], responseLanguage = '' } = {}) {
      const selected = selectSupportKnowledge(knowledge);
      const excerpt = firstKnowledgeExcerpt(selected);
      const chinese = /^zh(?:-|$)/iu.test(responseLanguage)
        || (!responseLanguage && /[\p{Script=Han}]/u.test(message));
      const reply = excerpt
        ? chinese
          ? `根据已配置的客服资料：${excerpt}`
          : `According to the configured support information: ${excerpt}`
        : chinese
          ? '当前知识库没有足够信息确认这个问题。请联系人工支持核实；不要发送密码、密钥或一次性验证码。'
          : 'The configured knowledge does not confirm this. Please check with a support representative, and do not share passwords, keys, or one-time codes.';
      return Object.freeze({
        model_id: LOCAL_SUPPORT_MODEL_ID,
        model_type: 'knowledge-excerpt',
        intent: 'general_support',
        confidence: excerpt ? 0.72 : 0.35,
        needs_handoff: !excerpt,
        feature_count: 0,
        reply
      });
    }
  });
}

export function selectSupportKnowledge(knowledge = []) {
  return (Array.isArray(knowledge) ? knowledge : [])
    .filter(isCustomerVisibleKnowledge)
    .slice(0, 8);
}

export function isCustomerVisibleKnowledge(item = {}) {
  return hasCustomerVisibility(item)
    && Boolean(String(item.snippet || item.content || item.text || item.summary || '').trim());
}

function firstKnowledgeExcerpt(knowledge = []) {
  const item = knowledge[0];
  if (!item) return '';
  return sanitizeContextText(item.snippet || item.content || item.text || item.summary || '', 700)
    .replace(/[#*_`]+/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}
