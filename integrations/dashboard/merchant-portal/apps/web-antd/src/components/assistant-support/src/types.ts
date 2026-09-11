import type { AssistantSourceCard } from '#/api/assistant-support';

export interface AssistantChatMessage {
  content: string;
  id: string;
  role: 'assistant' | 'user';
  sources?: AssistantSourceCard[];
}
