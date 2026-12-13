import { hour12Option } from '../../preferences/preferences';

export function formatMessageTime(iso: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    hour12: hour12Option(),
  }).format(new Date(iso));
}
