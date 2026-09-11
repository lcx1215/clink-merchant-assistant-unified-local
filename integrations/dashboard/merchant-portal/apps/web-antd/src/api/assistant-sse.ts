export interface AssistantSseEvent {
  data: unknown;
  eventName: string;
}

export function createAssistantSseDecoder() {
  let buffer = '';

  return {
    push(value: string) {
      buffer += String(value || '');
      return drainEvents(false);
    },
    finish(value = '') {
      buffer += String(value || '');
      return drainEvents(true);
    },
  };

  function drainEvents(includeTrailing: boolean) {
    const events: AssistantSseEvent[] = [];
    while (true) {
      const boundary = buffer.match(/\r?\n\r?\n/);
      if (!boundary || boundary.index === undefined) break;
      const rawEvent = buffer.slice(0, boundary.index);
      buffer = buffer.slice(boundary.index + boundary[0].length);
      const parsed = parseAssistantSseEvent(rawEvent);
      if (parsed) events.push(parsed);
    }

    if (includeTrailing) {
      const rawEvent = buffer.trim();
      buffer = '';
      const parsed = parseAssistantSseEvent(rawEvent);
      if (parsed) events.push(parsed);
    }
    return events;
  }
}

export function parseAssistantSseEvent(rawEvent: string) {
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of String(rawEvent || '').split(/\r?\n/)) {
    if (line.startsWith('event:')) {
      eventName = line.slice('event:'.length).trim() || 'message';
      continue;
    }
    if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  return {
    data: JSON.parse(dataLines.join('\n')) as unknown,
    eventName,
  };
}
