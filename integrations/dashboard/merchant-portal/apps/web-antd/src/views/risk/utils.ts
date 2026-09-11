import dayjs from 'dayjs';
import utcPlugion from 'dayjs/plugin/utc';

dayjs.extend(utcPlugion);

export function formatRiskTime(value?: string) {
  if (!value) return '-';
  const normalized = value.replace(/\.(\d{3})\d+(Z|[+-]\d{2}:\d{2})$/, '.$1$2');
  const parsed = dayjs.utc(normalized);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : value;
}
