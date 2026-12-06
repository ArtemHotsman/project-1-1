export interface BuildingDateSchedule {
  date: string;       // ISO формат "YYYY-MM-DD", наприклад "2026-10-03"
  startTime: string;  // "09:00"
  endTime: string;    // "18:00"
  notes: string;      // Нотатки для цієї конкретної дати
  isDefault?: boolean; // true, якщо підставлено стандартний графік об'єкта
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
  source?: 'schedule' | 'custom';
}

export interface UserProfile {
  initials: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
}

export type AppThemeMode = 'dark' | 'light';

export interface AppSettings {
  theme: AppThemeMode;
  notificationsEnabled: boolean;
  showDailyRoute: boolean;
}

export interface MapFocusRequest {
  buildingId?: string;
  buildingName: string;
  isoDate?: string;
  timestamp: number;
}

export interface BuildingWorkloadInfo {
  count: number;
  hasActiveNow: boolean;
}

/**
 * Повертає поточну локальну дату у форматі ISO "YYYY-MM-DD".
 */
export function getTodayIsoDate(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Повертає поточний локальний час у форматі "HH:MM".
 */
export function getCurrentTimeHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Перетворює рядок часу "HH:MM" у кількість хвилин від початку доби.
 */
export function parseTimeToMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Перевіряє перетин двох часових інтервалів у межах однієї доби.
 */
export function doTimeIntervalsOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  const sA = parseTimeToMinutes(startA);
  const sB = parseTimeToMinutes(startB);
  if (sA === null || sB === null) return false;

  const parsedEndA = parseTimeToMinutes(endA);
  const parsedEndB = parseTimeToMinutes(endB);
  const eA = parsedEndA !== null && parsedEndA > sA ? parsedEndA : sA + 60;
  const eB = parsedEndB !== null && parsedEndB > sB ? parsedEndB : sB + 60;

  return sA < eB && sB < eA;
}

/**
 * Перевіряє, чи потрапляє поточний час "HH:MM" у вказаний інтервал [startTime, endTime].
 */
export function isTimeWithinInterval(
  currentHHMM: string,
  startTime?: string,
  endTime?: string
): boolean {
  const nowMin = parseTimeToMinutes(currentHHMM);
  const startMin = parseTimeToMinutes(startTime);
  if (nowMin === null || startMin === null) return false;

  const parsedEnd = parseTimeToMinutes(endTime);
  const endMin = parsedEnd !== null && parsedEnd > startMin ? parsedEnd : startMin + 60;

  return nowMin >= startMin && nowMin < endMin;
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
