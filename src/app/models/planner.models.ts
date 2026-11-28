export interface BuildingDateSchedule {
  date: string;       // ISO формат "YYYY-MM-DD", наприклад "2026-10-03"
  startTime: string;  // "09:00"
  endTime: string;    // "18:00"
  notes: string;      // Нотатки для цієї конкретної дати
}

export interface Building {
  id: string;
  name: string;       // Назва об'єкта (наприклад «Буд 1», доступна для редагування)
  address: string;
  x: number;          // Відсоток по осі X на мапі
  y: number;          // Відсоток по осі Y на мапі
  schedules: Record<string, BuildingDateSchedule>; // Ключ: виключно ISO "YYYY-MM-DD"
  defaultSchedule?: {
    startTime: string;
    endTime: string;
    notes: string;
  };
}

export interface ScheduleEvent {
  id: string;
  time: string;         // Наприклад "09:00" або "09:00 - 18:00"
  buildingName: string; // Завжди синхронізована назва будинку
  date: string;         // ISO формат "YYYY-MM-DD"
  description: string;  // Опис або нотатки
  buildingId?: string;
  startTime?: string;
  endTime?: string;
}

export interface UserProfile {
  initials: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
}

/**
 * Обчислює ініціали (1–2 літери) на основі повного імені користувача.
 */
export function computeUserInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return Array.from(parts[0])[0].toLocaleUpperCase('uk-UA');
  }
  const first = Array.from(parts[0])[0];
  const second = Array.from(parts[1])[0];
  return `${first}${second}`.toLocaleUpperCase('uk-UA');
}

// Утиліти для роботи з датами (ISO YYYY-MM-DD <-> ДД.ММ.РРРР)
export function toDisplayDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return isoDate;
}

export function toIsoDate(displayDate: string): string {
  if (!displayDate) return '';
  const parts = displayDate.split('.');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return displayDate;
}

export function shiftIsoDate(isoDate: string, days: number): string {
  if (!isoDate) return isoDate;
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    const d = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return isoDate;
}
