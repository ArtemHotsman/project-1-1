import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, Subject, of } from 'rxjs';
import {
  AppSettings,
  AppThemeMode,
  Building,
  BuildingDateSchedule,
  BuildingWorkloadInfo,
  MapFocusRequest,
  ScheduleEvent,
  UserProfile,
  computeUserInitials,
  doTimeIntervalsOverlap,
  getCurrentTimeHHMM,
  getTodayIsoDate,
  isTimeWithinInterval,
  parseTimeToMinutes,
  toIsoDate
} from '../models/planner.models';

export interface PlannerBackup {
  version: 1;
  exportedAt: string;
  buildings: Building[];
  events: ScheduleEvent[];
  profile: UserProfile;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown, maxLength = 2000): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;

const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(value);

const hasValidInterval = (start: unknown, end: unknown): boolean => {
  if (!isTime(start) || !isTime(end)) return false;
  const startMinutes = parseTimeToMinutes(start);
  const endMinutes = parseTimeToMinutes(end);
  return startMinutes !== null && endMinutes !== null && endMinutes > startMinutes;
};

const isTimeValue = (value: unknown): boolean => {
  if (isTime(value)) return true;
  if (typeof value !== 'string') return false;
  const range = value.match(/^([01]?\d|2[0-3]):[0-5]\d\s*[-–—]\s*([01]?\d|2[0-3]):[0-5]\d$/);
  return Boolean(range && hasValidInterval(range[1].padStart(5, '0'), range[2].padStart(5, '0')));
};

const isBuilding = (value: unknown): value is Building => {
  if (!isRecord(value) || !isText(value['id'], 120) || !isText(value['name'], 80) ||
    typeof value['address'] !== 'string' || value['address'].length > 160 ||
    typeof value['x'] !== 'number' || !Number.isFinite(value['x']) || value['x'] < 0 || value['x'] > 100 ||
    typeof value['y'] !== 'number' || !Number.isFinite(value['y']) || value['y'] < 0 || value['y'] > 100 ||
    !isRecord(value['schedules'])) return false;

  for (const [date, item] of Object.entries(value['schedules'])) {
    if (!isIsoDate(date) || !isRecord(item) || item['date'] !== date ||
      !hasValidInterval(item['startTime'], item['endTime']) || typeof item['notes'] !== 'string' || item['notes'].length > 1000) return false;
  }

  if (value['defaultSchedule'] !== undefined) {
    const schedule = value['defaultSchedule'];
    if (!isRecord(schedule) || !hasValidInterval(schedule['startTime'], schedule['endTime']) ||
      typeof schedule['notes'] !== 'string' || schedule['notes'].length > 1000) return false;
  }
  return true;
};

const isScheduleEvent = (value: unknown): value is ScheduleEvent => {
  if (!isRecord(value) || !isText(value['id'], 160) || !isText(value['buildingName'], 80) ||
    !isIsoDate(value['date']) || !isText(value['description'], 500) || !isTimeValue(value['time'])) return false;
  if (value['buildingId'] !== undefined && !isText(value['buildingId'], 120)) return false;
  if (value['startTime'] !== undefined && !isTime(value['startTime'])) return false;
  if (value['endTime'] !== undefined && !isTime(value['endTime'])) return false;
  if (value['startTime'] !== undefined && value['endTime'] !== undefined &&
    !hasValidInterval(value['startTime'], value['endTime'])) return false;
  return value['source'] === undefined || value['source'] === 'schedule' || value['source'] === 'custom';
};

const isUserProfile = (value: unknown): value is UserProfile =>
  isRecord(value) && isText(value['name'], 80) && isText(value['email'], 254) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value['email']) &&
  (value['avatarUrl'] === undefined || value['avatarUrl'] === null ||
    (typeof value['avatarUrl'] === 'string' && value['avatarUrl'].startsWith('data:image/') && value['avatarUrl'].length <= 2_000_000));

const isAppSettings = (value: unknown): value is AppSettings =>
  isRecord(value) && (value['theme'] === 'dark' || value['theme'] === 'light') &&
  typeof value['notificationsEnabled'] === 'boolean' && typeof value['showDailyRoute'] === 'boolean';

@Injectable({
  providedIn: 'root'
})
export class MockPlannerService {

  // ==========================================
  // MOCK DATA
  // ==========================================

  // MOCK DATA: Початковий список об'єктів (будинків) на карті зі словником розкладів за ISO-датами
  private readonly defaultBuildings: Building[] = [
    {
      id: 'bud-1',
      name: 'Буд 1',
      address: 'вул. Центральна, 1',
      x: 28,
      y: 35,
      schedules: {
        [getTodayIsoDate()]: { date: getTodayIsoDate(), startTime: '09:00', endTime: '18:00', notes: 'Демо-графік на сьогодні.' },
        '2026-10-03': {
          date: '2026-10-03',
          startTime: '09:00',
          endTime: '18:00',
          notes: 'Тут відображатимуться дні та години роботи.'
        },
        '2026-11-01': {
          date: '2026-11-01',
          startTime: '09:00',
          endTime: '18:00',
          notes: 'Плановий огляд об\'єкта.'
        }
      },
      defaultSchedule: {
        startTime: '09:00',
        endTime: '18:00',
        notes: 'Стандартний графік роботи.'
      }
    },
    {
      id: 'bud-2',
      name: 'Буд 2',
      address: 'вул. Соборна, 15',
      x: 72,
      y: 52,
      schedules: {
        [getTodayIsoDate()]: { date: getTodayIsoDate(), startTime: '08:30', endTime: '18:00', notes: 'Доступний сьогодні; потрібен електронний пропуск.' },
        '2026-10-03': {
          date: '2026-10-03',
          startTime: '08:30',
          endTime: '18:00',
          notes: 'Необхідний електронний пропуск для доступу.'
        },
        '2026-11-01': {
          date: '2026-11-01',
          startTime: '10:30',
          endTime: '19:00',
          notes: 'Технічна інспекція систем вентиляції.'
        }
      },
      defaultSchedule: {
        startTime: '08:30',
        endTime: '18:00',
        notes: 'Пн-Пт: 08:30 - 18:00.'
      }
    },
    {
      id: 'bud-3',
      name: 'Буд 3',
      address: 'просп. Миру, 28',
      x: 32,
      y: 72,
      schedules: {
        [getTodayIsoDate()]: { date: getTodayIsoDate(), startTime: '08:00', endTime: '20:00', notes: 'Демо-графік на сьогодні.' },
        '2026-10-03': {
          date: '2026-10-03',
          startTime: '08:00',
          endTime: '20:00',
          notes: 'Зона завантаження з боку внутрішнього двору.'
        },
        '2026-11-01': {
          date: '2026-11-01',
          startTime: '12:00',
          endTime: '20:00',
          notes: 'Прийом поставок будівельних матеріалів.'
        }
      },
      defaultSchedule: {
        startTime: '08:00',
        endTime: '20:00',
        notes: 'Щоденно: 08:00 - 20:00.'
      }
    },
    {
      id: 'bud-4',
      name: 'Буд 4',
      address: 'вул. Київська, 42',
      x: 68,
      y: 26,
      schedules: {
        [getTodayIsoDate()]: { date: getTodayIsoDate(), startTime: '09:00', endTime: '18:00', notes: 'Планова перевірка сьогодні.' },
        '2026-11-01': {
          date: '2026-11-01',
          startTime: '14:00',
          endTime: '17:00',
          notes: 'Планова перевірка об\'єкта.'
        }
      },
      defaultSchedule: {
        startTime: '09:00',
        endTime: '18:00',
        notes: 'Стандартний графік роботи.'
      }
    },
    {
      id: 'bud-5',
      name: 'Буд 5',
      address: 'просп. Незалежності, 10',
      x: 54,
      y: 76,
      schedules: {
        [getTodayIsoDate()]: { date: getTodayIsoDate(), startTime: '09:00', endTime: '18:00', notes: 'Демо-графік на сьогодні.' },
        '2026-11-01': {
          date: '2026-11-01',
          startTime: '16:30',
          endTime: '18:30',
          notes: 'Розвантаження обладнання.'
        }
      },
      defaultSchedule: {
        startTime: '09:00',
        endTime: '18:00',
        notes: 'Стандартний графік роботи.'
      }
    }
  ];

  private readonly buildingsStorageKey = 'planner_buildings';
  private readonly buildingsMigrationKey = 'planner_buildings_migrated_v2';
  private readonly eventsStorageKey = 'planner_events';
  private readonly profileStorageKey = 'planner_user_profile';
  private readonly settingsStorageKey = 'planner_app_settings';
  private readonly authStorageKey = 'planner_auth_signed_in';

  // MOCK DATA: Профіль користувача за замовчуванням
  private readonly defaultUserProfile: UserProfile = {
    initials: 'АГ',
    name: 'Артем Гоцман',
    email: 'kn253_gai@student.ztu.edu.ua'
  };

  // MOCK DATA: Налаштування застосунку за замовчуванням
  private readonly defaultAppSettings: AppSettings = {
    theme: 'dark',
    notificationsEnabled: false,
    showDailyRoute: true
  };

  private buildings: Building[] = this.loadStoredBuildings();
  private customEvents: ScheduleEvent[] = this.loadStoredEvents();
  private buildings$ = new BehaviorSubject<Building[]>([...this.buildings]);
  private eventsChanged$ = new BehaviorSubject<void>(undefined);
  private userProfile$ = new BehaviorSubject<UserProfile>(this.loadStoredProfile());
  private appSettings$ = new BehaviorSubject<AppSettings>(this.loadStoredSettings());
  private authSignedIn$ = new BehaviorSubject<boolean>(this.loadStoredAuthState());
  private mapFocusRequest$ = new Subject<MapFocusRequest>();

  // Отримання списку будинків
  getBuildings(): Observable<Building[]> {
    return this.buildings$.asObservable();
  }

  // Отримання будинку за ID
  getBuildingById(id: string): Observable<Building | undefined> {
    const building = this.buildings.find(b => b.id === id);
    return of(building ? JSON.parse(JSON.stringify(building)) : undefined);
  }

  // Отримання розкладу для будинку на конкретну ISO-дату (із fallback на defaultSchedule)
  getBuildingSchedule(buildingId: string, isoDate: string): Observable<BuildingDateSchedule | null> {
    const building = this.buildings.find(b => b.id === buildingId);
    if (!building) return of(null);

    const schedule = building.schedules[isoDate];
    if (schedule) {
      return of({ ...schedule, isDefault: false });
    }

    if (building.defaultSchedule) {
      return of({
        date: isoDate,
        startTime: building.defaultSchedule.startTime,
        endTime: building.defaultSchedule.endTime,
        notes: building.defaultSchedule.notes,
        isDefault: true
      });
    }

    return of(null);
  }

  // Оновлення будинку (назви, адреси) та збереження розкладу на ISO-дату
  updateBuilding(
    buildingId: string,
    name: string,
    isoDate: string,
    startTime: string,
    endTime: string,
    notes: string,
    address?: string
  ): Observable<{ building: Building; schedule: BuildingDateSchedule }> {
    const bIndex = this.buildings.findIndex(b => b.id === buildingId);
    if (bIndex === -1) {
      throw new Error('Будинок не знайдено');
    }

    const cleanName = name.trim() || this.buildings[bIndex].name;
    const cleanAddress = address !== undefined ? address.trim() : this.buildings[bIndex].address;
    const cleanDate = isoDate.trim();
    const cleanStart = startTime.trim() || '09:00';
    const cleanEnd = endTime.trim() || '18:00';
    const cleanNotes = notes.trim() || '...';

    const newSchedule: BuildingDateSchedule = {
      date: cleanDate,
      startTime: cleanStart,
      endTime: cleanEnd,
      notes: cleanNotes
    };

    // Оновлюємо ім'я, адресу та запис у словнику schedules
    this.buildings[bIndex] = {
      ...this.buildings[bIndex],
      name: cleanName,
      address: cleanAddress,
      schedules: {
        ...this.buildings[bIndex].schedules,
        [cleanDate]: newSchedule
      }
    };

    // Синхронізуємо назву будинку у збережених подіях користувача
    let eventsUpdated = false;
    this.customEvents = this.customEvents.map(evt => {
      if (evt.buildingId === buildingId && evt.buildingName !== cleanName) {
        eventsUpdated = true;
        return { ...evt, buildingName: cleanName };
      }
      return evt;
    });
    if (eventsUpdated) {
      this.saveEventsToStorage();
    }

    const updatedBuilding = JSON.parse(JSON.stringify(this.buildings[bIndex]));

    this.saveBuildingsToStorage();

    // Оповіщаємо про зміни
    this.buildings$.next([...this.buildings]);
    this.eventsChanged$.next();

    return of({ building: updatedBuilding, schedule: newSchedule });
  }

  // Створення нового об'єкта на карті з реактивним оновленням та збереженням у localStorage
  createBuilding(
    name: string,
    workSchedule: string,
    notes: string,
    isoDate: string = getTodayIsoDate(),
    customCoords?: { x: number; y: number },
    address: string = ''
  ): Observable<Building> {
    const cleanName = name.trim() || `Буд ${this.buildings.length + 1}`;
    const cleanAddress = (address || '').trim();
    const cleanDate = isoDate.trim() || getTodayIsoDate();
    const { startTime, endTime } = this.parseWorkSchedule(workSchedule);
    const cleanNotes = notes.trim();
    const fallbackCoords = this.getNextBuildingCoordinates();
    const coords = customCoords && Number.isFinite(customCoords.x) && Number.isFinite(customCoords.y)
      ? { x: this.clampCoord(customCoords.x), y: this.clampCoord(customCoords.y) }
      : fallbackCoords;

    const newBuilding: Building = {
      id: `bud-${Date.now()}`,
      name: cleanName,
      address: cleanAddress,
      x: coords.x,
      y: coords.y,
      schedules: {
        [cleanDate]: {
          date: cleanDate,
          startTime,
          endTime,
          notes: cleanNotes
        }
      },
      defaultSchedule: {
        startTime,
        endTime,
        notes: cleanNotes
      }
    };

    this.buildings = [...this.buildings, newBuilding];
    this.saveBuildingsToStorage();
    this.buildings$.next([...this.buildings]);

    return of(JSON.parse(JSON.stringify(newBuilding)));
  }

  // Знімок користувацьких подій конкретного будинку (для Undo видалення в конструкторі)
  getCustomEventsForBuildingSnapshot(buildingId: string): ScheduleEvent[] {
    return this.customEvents
      .filter(evt => evt.buildingId === buildingId)
      .map(evt => ({ ...evt }));
  }

  // Видалення будинку з карти за ID із збереженням у localStorage
  deleteBuilding(buildingId: string): Observable<boolean> {
    const before = this.buildings.length;
    this.buildings = this.buildings.filter(b => b.id !== buildingId);
    if (this.buildings.length === before) return of(false);
    this.customEvents = this.customEvents.filter(e => e.buildingId !== buildingId);
    this.saveBuildingsToStorage();
    this.saveEventsToStorage();
    this.buildings$.next([...this.buildings]);
    this.eventsChanged$.next();
    return of(true);
  }

  // Відновлення видаленого будинку та його подій (Undo у режимі конструктора)
  restoreBuilding(building: Building, relatedEvents: ScheduleEvent[] = []): Observable<Building> {
    const copy: Building = JSON.parse(JSON.stringify(building));
    if (!this.buildings.some(b => b.id === copy.id)) {
      this.buildings = [...this.buildings, copy];
      this.saveBuildingsToStorage();
    }

    if (relatedEvents.length > 0) {
      const existingIds = new Set(this.customEvents.map(e => e.id));
      const toRestore = relatedEvents
        .filter(e => !existingIds.has(e.id))
        .map(e => ({ ...e }));
      if (toRestore.length > 0) {
        this.customEvents = [...this.customEvents, ...toRestore];
        this.saveEventsToStorage();
      }
    }

    this.buildings$.next([...this.buildings]);
    this.eventsChanged$.next();
    return of(JSON.parse(JSON.stringify(copy)));
  }

  // Оновлення координат будинку (для режиму конструктора) із збереженням у localStorage
  updateBuildingCoordinates(buildingId: string, x: number, y: number): Observable<Building | null> {
    const bIndex = this.buildings.findIndex(b => b.id === buildingId);
    if (bIndex === -1) {
      return of(null);
    }

    const updatedBuilding: Building = {
      ...this.buildings[bIndex],
      x: this.clampCoord(x),
      y: this.clampCoord(y)
    };

    this.buildings[bIndex] = updatedBuilding;
    this.saveBuildingsToStorage();
    this.buildings$.next([...this.buildings]);

    return of(JSON.parse(JSON.stringify(updatedBuilding)));
  }

  // Потік повідомлень про зміну розкладу або подій
  getEventsChanged(): Observable<void> {
    return this.eventsChanged$.asObservable();
  }

  // Повертає всі події (з графіків будинків та додані користувачем)
  getAllEventsSnapshot(): ScheduleEvent[] {
    const allEvents: ScheduleEvent[] = [];

    this.buildings.forEach(building => {
      Object.values(building.schedules || {}).forEach(schedule => {
        allEvents.push({
          id: `evt-${building.id}-${schedule.date}`,
          time: schedule.startTime,
          buildingName: building.name,
          date: schedule.date,
          description: schedule.notes || '...',
          buildingId: building.id,
          startTime: schedule.startTime,
          endTime: schedule.endTime,
          source: 'schedule'
        });
      });
    });

    this.customEvents.forEach(evt => {
      const building = this.buildings.find(b => b.id === evt.buildingId);
      allEvents.push({
        ...evt,
        buildingName: building ? building.name : evt.buildingName,
        source: 'custom'
      });
    });

    return allEvents;
  }

  // Динамічне формування подій для Загального розкладу на вибрану ISO-дату
  getEvents(dateInput: string, buildingNameFilter?: string, sortAsc: boolean = true): Observable<ScheduleEvent[]> {
    // Підтримуємо як ISO (YYYY-MM-DD), так і старий формат DD.MM.YYYY, приводячи до ISO
    const isoDate = dateInput.includes('.') ? toIsoDate(dateInput) : dateInput;

    const resultEvents: ScheduleEvent[] = [];

    // 1. Формуємо події з усіх будинків, у яких є розклад на цю дату
    this.buildings.forEach(building => {
      const schedule = building.schedules[isoDate];
      if (schedule) {
        resultEvents.push({
          id: `evt-${building.id}-${isoDate}`,
          time: schedule.startTime,
          buildingName: building.name, // Завжди актуальна назва!
          date: isoDate,
          description: schedule.notes || '...',
          buildingId: building.id,
          startTime: schedule.startTime,
          endTime: schedule.endTime,
          source: 'schedule'
        });
      }
    });

    // 2. Додаємо події, створені користувачем для цієї дати
    this.customEvents.forEach(evt => {
      if (evt.date === isoDate) {
        const building = this.buildings.find(b => b.id === evt.buildingId);
        resultEvents.push({
          ...evt,
          buildingName: building ? building.name : evt.buildingName,
          source: 'custom'
        });
      }
    });

    // 3. Фільтрація за будинком
    let filtered = resultEvents;
    if (buildingNameFilter && buildingNameFilter !== 'all') {
      filtered = filtered.filter(e => e.buildingName.toLowerCase() === buildingNameFilter.toLowerCase());
    }

    // 4. Сортування за часом
    filtered.sort((a, b) => {
      const cmp = a.time.localeCompare(b.time);
      return sortAsc ? cmp : -cmp;
    });

    return of(filtered);
  }

  // Повертає відсортований список унікальних ISO-дат, на які є розклад або події
  getDatesWithEvents(buildingNameFilter?: string, buildingId?: string): string[] {
    const dates = new Set<string>();
    const hasNameFilter = Boolean(buildingNameFilter && buildingNameFilter !== 'all');

    this.buildings.forEach(building => {
      if (buildingId && building.id !== buildingId) {
        return;
      }
      if (hasNameFilter && building.name.toLowerCase() !== buildingNameFilter!.toLowerCase()) {
        return;
      }
      Object.keys(building.schedules || {}).forEach(dateKey => {
        if (dateKey) {
          dates.add(dateKey);
        }
      });
    });

    this.customEvents.forEach(evt => {
      const building = this.buildings.find(b => b.id === evt.buildingId);
      const resolvedName = building ? building.name : evt.buildingName;
      if (buildingId && evt.buildingId !== buildingId) {
        return;
      }
      if (hasNameFilter && resolvedName.toLowerCase() !== buildingNameFilter!.toLowerCase()) {
        return;
      }
      if (evt.date) {
        dates.add(evt.date);
      }
    });

    return Array.from(dates).sort();
  }

  // Отримання користувацьких подій конкретного будинку на конкретну дату
  getBuildingEventsForDate(buildingId: string, isoDate: string): ScheduleEvent[] {
    return this.customEvents
      .filter(evt => evt.buildingId === buildingId && evt.date === isoDate)
      .map(evt => ({ ...evt, source: 'custom' as const }))
      .sort((a, b) => (a.startTime || a.time).localeCompare(b.startTime || b.time));
  }

  // Перевірка перетину часу з подіями в інших будинках на ту саму дату
  findConflictingEvent(
    isoDate: string,
    startTime: string,
    endTime: string,
    excludeBuildingId?: string,
    excludeEventId?: string
  ): ScheduleEvent | null {
    const cleanDate = isoDate.includes('.') ? toIsoDate(isoDate) : isoDate;
    const sameDayEvents = this.getAllEventsSnapshot().filter(evt => evt.date === cleanDate);

    for (const evt of sameDayEvents) {
      if (excludeEventId && evt.id === excludeEventId) {
        continue;
      }
      if (excludeBuildingId && evt.buildingId === excludeBuildingId) {
        continue;
      }
      const evtStart = evt.startTime || evt.time;
      const evtEnd = evt.endTime || '';
      if (doTimeIntervalsOverlap(startTime, endTime, evtStart, evtEnd)) {
        return evt;
      }
    }

    return null;
  }

  // Додавання нової події з картки будинку на карті з реактивним оновленням та збереженням
  addBuildingEvent(
    buildingId: string,
    isoDate: string,
    startTime: string,
    endTime: string,
    title: string
  ): Observable<ScheduleEvent> {
    const building = this.buildings.find(b => b.id === buildingId);
    if (!building) {
      throw new Error('Будинок не знайдено');
    }

    const cleanStart = startTime.trim() || '09:00';
    const cleanEnd = endTime.trim() || '10:00';
    const cleanTitle = title.trim() || 'Запланована подія';

    const newEvent: ScheduleEvent = {
      id: `custom-evt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      time: cleanStart,
      startTime: cleanStart,
      endTime: cleanEnd,
      buildingId: building.id,
      buildingName: building.name,
      date: isoDate,
      description: cleanTitle,
      source: 'custom'
    };

    this.customEvents = [...this.customEvents, newEvent];
    this.saveEventsToStorage();
    this.eventsChanged$.next();

    return of({ ...newEvent });
  }

  // Оновлення користувацької події за ID
  updateBuildingEvent(
    eventId: string,
    startTime: string,
    endTime: string,
    title: string
  ): Observable<ScheduleEvent | null> {
    const idx = this.customEvents.findIndex(evt => evt.id === eventId);
    if (idx === -1) {
      return of(null);
    }

    const cleanStart = startTime.trim() || '09:00';
    const cleanEnd = endTime.trim() || '10:00';
    const cleanTitle = title.trim() || 'Запланована подія';

    const updated: ScheduleEvent = {
      ...this.customEvents[idx],
      time: cleanStart,
      startTime: cleanStart,
      endTime: cleanEnd,
      description: cleanTitle,
      source: 'custom'
    };

    this.customEvents = this.customEvents.map(evt => (evt.id === eventId ? updated : evt));
    this.saveEventsToStorage();
    this.eventsChanged$.next();

    return of({ ...updated });
  }

  // Видалення користувацької події за ID
  deleteBuildingEvent(eventId: string): Observable<boolean> {
    const before = this.customEvents.length;
    this.customEvents = this.customEvents.filter(evt => evt.id !== eventId);
    if (this.customEvents.length === before) {
      return of(false);
    }

    this.saveEventsToStorage();
    this.eventsChanged$.next();
    return of(true);
  }

  // Видалення графіка роботи будинку на конкретну дату
  deleteBuildingSchedule(buildingId: string, isoDate: string): Observable<boolean> {
    const bIndex = this.buildings.findIndex(b => b.id === buildingId);
    if (bIndex === -1 || !this.buildings[bIndex].schedules?.[isoDate]) {
      return of(false);
    }

    const nextSchedules = { ...this.buildings[bIndex].schedules };
    delete nextSchedules[isoDate];

    this.buildings[bIndex] = {
      ...this.buildings[bIndex],
      schedules: nextSchedules
    };

    this.saveBuildingsToStorage();
    this.buildings$.next([...this.buildings]);
    this.eventsChanged$.next();
    return of(true);
  }

  // Розрахунок завантаженості кожного будинку на вибрану дату (кількість подій + чи активна подія зараз)
  getBuildingWorkloadMap(isoDate: string): Record<string, BuildingWorkloadInfo> {
    const isToday = isoDate === getTodayIsoDate();
    const nowHHMM = isToday ? getCurrentTimeHHMM() : '';
    const map: Record<string, BuildingWorkloadInfo> = {};

    this.buildings.forEach(building => {
      let count = 0;
      let hasActiveNow = false;

      const schedule = building.schedules[isoDate];
      if (schedule) {
        count += 1;
        if (isToday && isTimeWithinInterval(nowHHMM, schedule.startTime, schedule.endTime)) {
          hasActiveNow = true;
        }
      }

      const dayCustomEvents = this.customEvents.filter(
        evt => evt.buildingId === building.id && evt.date === isoDate
      );
      count += dayCustomEvents.length;
      if (isToday && !hasActiveNow) {
        for (const evt of dayCustomEvents) {
          if (isTimeWithinInterval(nowHHMM, evt.startTime || evt.time, evt.endTime)) {
            hasActiveNow = true;
            break;
          }
        }
      }

      map[building.id] = { count, hasActiveNow };
    });

    return map;
  }

  // Навігація з розкладу до конкретного будинку на карті
  getMapFocusRequests(): Observable<MapFocusRequest> {
    return this.mapFocusRequest$.asObservable();
  }

  requestMapFocus(buildingId: string | undefined, buildingName: string, isoDate?: string): void {
    this.mapFocusRequest$.next({
      buildingId,
      buildingName,
      isoDate,
      timestamp: Date.now()
    });
  }

  // Реактивне керування налаштуваннями (тема та сповіщення)
  getAppSettings(): Observable<AppSettings> {
    return this.appSettings$.asObservable();
  }

  getAppSettingsSnapshot(): AppSettings {
    return { ...this.appSettings$.value };
  }

  updateTheme(theme: AppThemeMode): void {
    const next: AppSettings = { ...this.appSettings$.value, theme };
    this.saveSettingsToStorage(next);
    this.appSettings$.next(next);
  }

  updateNotificationsEnabled(notificationsEnabled: boolean): void {
    const next: AppSettings = { ...this.appSettings$.value, notificationsEnabled };
    this.saveSettingsToStorage(next);
    this.appSettings$.next(next);
  }

  updateShowDailyRoute(showDailyRoute: boolean): void {
    const next: AppSettings = { ...this.appSettings$.value, showDailyRoute };
    this.saveSettingsToStorage(next);
    this.appSettings$.next(next);
  }

  // Поточна статистика локальних даних (для розділу «Конфіденційність та дані»)
  getDataStatsSnapshot(): { buildingsCount: number; customEventsCount: number } {
    return {
      buildingsCount: this.buildings.length,
      customEventsCount: this.customEvents.length
    };
  }

  // Повне скидання будівель та подій до початкових тестових даних
  resetToDefaultData(): Observable<void> {
    this.buildings = JSON.parse(JSON.stringify(this.defaultBuildings));
    this.customEvents = [];
    this.saveBuildingsToStorage();
    this.saveEventsToStorage();
    try {
      localStorage.setItem(this.buildingsMigrationKey, '1');
    } catch {
      // Ігноруємо помилку доступу до localStorage
    }
    this.buildings$.next([...this.buildings]);
    this.eventsChanged$.next();
    return of(undefined);
  }

  // Керування локальною сесією профілю (вхід / вихід без бекенду)
  getAuthSignedIn(): Observable<boolean> {
    return this.authSignedIn$.asObservable();
  }

  isSignedInSnapshot(): boolean {
    return this.authSignedIn$.value;
  }

  signOutLocal(): Observable<void> {
    this.saveAuthStateToStorage(false);
    this.authSignedIn$.next(false);
    return of(undefined);
  }

  signInLocal(name?: string, email?: string): Observable<UserProfile> {
    if (name !== undefined && email !== undefined) {
      const cleanName = name.trim() || this.defaultUserProfile.name;
      const cleanEmail = email.trim() || this.defaultUserProfile.email;
      const nextProfile: UserProfile = {
        name: cleanName,
        email: cleanEmail,
        initials: computeUserInitials(cleanName),
        avatarUrl: null
      };
      this.saveProfileToStorage(nextProfile);
      this.userProfile$.next(nextProfile);
    }

    this.saveAuthStateToStorage(true);
    this.authSignedIn$.next(true);
    return of({ ...this.userProfile$.value });
  }

  signInWithDefaultProfile(): Observable<UserProfile> {
    const demoProfile: UserProfile = {
      ...this.defaultUserProfile,
      avatarUrl: null
    };
    this.saveProfileToStorage(demoProfile);
    this.userProfile$.next(demoProfile);
    this.saveAuthStateToStorage(true);
    this.authSignedIn$.next(true);
    return of({ ...demoProfile });
  }

  // Отримання профілю користувача (реактивний потік)
  getUserProfile(): Observable<UserProfile> {
    return this.userProfile$.asObservable();
  }

  // Оновлення даних профілю з автоматичним розрахунком ініціалів і збереженням у localStorage
  updateUserProfile(name: string, email: string, avatarUrl?: string | null): Observable<UserProfile> {
    const cleanName = name.trim() || this.defaultUserProfile.name;
    const cleanEmail = email.trim() || this.defaultUserProfile.email;
    const currentAvatar = this.userProfile$.value.avatarUrl ?? null;
    const nextAvatar = avatarUrl !== undefined ? avatarUrl : currentAvatar;

    const updatedProfile: UserProfile = {
      name: cleanName,
      email: cleanEmail,
      initials: computeUserInitials(cleanName),
      avatarUrl: nextAvatar
    };

    this.saveProfileToStorage(updatedProfile);
    this.userProfile$.next(updatedProfile);
    return of({ ...updatedProfile });
  }

  // Оновлення лише фото аватара користувача зі збереженням у localStorage
  updateUserAvatar(avatarUrl: string | null): Observable<UserProfile> {
    const current = this.userProfile$.value;
    const updatedProfile: UserProfile = {
      ...current,
      avatarUrl
    };

    this.saveProfileToStorage(updatedProfile);
    this.userProfile$.next(updatedProfile);
    return of({ ...updatedProfile });
  }

  private saveProfileToStorage(profile: UserProfile): void {
    try {
      localStorage.setItem(this.profileStorageKey, JSON.stringify(profile));
    } catch {
      // Ігноруємо помилку доступу до localStorage
    }
  }

  private loadStoredProfile(): UserProfile {
    try {
      const raw = localStorage.getItem(this.profileStorageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isUserProfile(parsed)) {
          const name = parsed.name.trim();
          return { name, email: parsed.email.trim(), initials: computeUserInitials(name), avatarUrl: parsed.avatarUrl ?? null };
        }
        console.warn(`[MockPlannerService] Некоректні дані у ${this.profileStorageKey}; використано профіль за замовчуванням.`);
      }
    } catch (error) {
      console.warn(`[MockPlannerService] Не вдалося прочитати ${this.profileStorageKey}; використано профіль за замовчуванням.`, error);
    }

    return { ...this.defaultUserProfile, avatarUrl: null };
  }

  private parseWorkSchedule(workSchedule: string): { startTime: string; endTime: string } {
    const raw = (workSchedule || '').trim() || '09:00 - 18:00';
    const match = raw.match(/^(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})$/);
    if (match) {
      return {
        startTime: match[1].padStart(5, '0'),
        endTime: match[2].padStart(5, '0')
      };
    }
    return {
      startTime: raw,
      endTime: ''
    };
  }

  getNextBuildingCoordinates(): { x: number; y: number } {
    const candidates: Array<{ x: number; y: number }> = [
      { x: 66, y: 28 },
      { x: 50, y: 50 },
      { x: 74, y: 70 },
      { x: 48, y: 28 },
      { x: 24, y: 52 },
      { x: 64, y: 40 },
      { x: 52, y: 68 },
      { x: 36, y: 44 },
      { x: 58, y: 34 },
      { x: 42, y: 60 }
    ];

    let bestSlot = candidates[0];
    let bestMinDistance = -1;

    for (const slot of candidates) {
      const minDistance = this.buildings.reduce((min, b) => {
        const dist = Math.hypot(slot.x - b.x, slot.y - b.y);
        return Math.min(min, dist);
      }, Number.POSITIVE_INFINITY);

      if (minDistance > bestMinDistance) {
        bestMinDistance = minDistance;
        bestSlot = slot;
      }
    }

    return bestSlot;
  }

  private clampCoord(value: number): number {
    return Math.round(Math.min(95, Math.max(5, value)) * 10) / 10;
  }

  private saveBuildingsToStorage(): void {
    try {
      localStorage.setItem(this.buildingsStorageKey, JSON.stringify(this.buildings));
    } catch {
      // Ігноруємо помилку доступу до localStorage
    }
  }

  private loadStoredEvents(): ScheduleEvent[] {
    try {
      const raw = localStorage.getItem(this.eventsStorageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.every(isScheduleEvent)) return parsed;
        console.warn(`[MockPlannerService] Некоректні дані у ${this.eventsStorageKey}; використано демо-події.`);
        return this.createDemoEventsForToday();
      }
    } catch (error) {
      console.warn(`[MockPlannerService] Не вдалося прочитати ${this.eventsStorageKey}; використано демо-події.`, error);
    }
    return this.createDemoEventsForToday();
  }

  private createDemoEventsForToday(): ScheduleEvent[] {
    const now = new Date();
    const roundedStart = Math.ceil((now.getHours() * 60 + now.getMinutes() + 25) / 5) * 5;
    const startMinutes = Math.min(roundedStart, 22 * 60);
    const startTime = `${String(Math.floor(startMinutes / 60)).padStart(2, '0')}:${String(startMinutes % 60).padStart(2, '0')}`;
    const endMinutes = startMinutes + 45;
    const endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;
    const secondStartMinutes = Math.min(startMinutes + 90, 22 * 60);
    const secondStartTime = `${String(Math.floor(secondStartMinutes / 60)).padStart(2, '0')}:${String(secondStartMinutes % 60).padStart(2, '0')}`;
    const secondEndMinutes = secondStartMinutes + 45;
    const secondEndTime = `${String(Math.floor(secondEndMinutes / 60)).padStart(2, '0')}:${String(secondEndMinutes % 60).padStart(2, '0')}`;
    return [
      { id: 'demo-today-inspection', buildingId: 'bud-1', buildingName: 'Буд 1', date: getTodayIsoDate(), time: startTime, startTime, endTime, description: 'Демонстраційний огляд об’єкта', source: 'custom' },
      { id: 'demo-today-delivery', buildingId: 'bud-2', buildingName: 'Буд 2', date: getTodayIsoDate(), time: secondStartTime, startTime: secondStartTime, endTime: secondEndTime, description: 'Демонстраційне доставлення матеріалів', source: 'custom' }
    ];
  }

  loadDemoDataForToday(): void {
    if (this.buildings.length === 0) {
      this.buildings = JSON.parse(JSON.stringify(this.defaultBuildings)) as Building[];
    }
    const availableBuildings = this.buildings.slice(0, 2);
    const generatedEvents = this.createDemoEventsForToday().slice(0, availableBuildings.length)
      .map((event, index) => ({
        ...event,
        buildingId: availableBuildings[index].id,
        buildingName: availableBuildings[index].name
      }));
    const demoIds = new Set(['demo-today-inspection', 'demo-today-delivery']);
    this.customEvents = [
      ...this.customEvents.filter(event => !demoIds.has(event.id)),
      ...generatedEvents
    ];
    this.saveBuildingsToStorage();
    this.saveEventsToStorage();
    this.buildings$.next([...this.buildings]);
    this.eventsChanged$.next();
  }

  exportBackup(): PlannerBackup {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      buildings: JSON.parse(JSON.stringify(this.buildings)) as Building[],
      events: JSON.parse(JSON.stringify(this.customEvents)) as ScheduleEvent[],
      profile: { ...this.userProfile$.value }
    };
  }

  importBackup(value: unknown): boolean {
    if (!isRecord(value) || value['version'] !== 1 || !isText(value['exportedAt'], 64) ||
      Number.isNaN(Date.parse(value['exportedAt'])) || !Array.isArray(value['buildings']) ||
      !value['buildings'].every(isBuilding) || !Array.isArray(value['events']) ||
      !value['events'].every(isScheduleEvent) || !isUserProfile(value['profile'])) return false;

    const buildings = value['buildings'] as Building[];
    const events = value['events'] as ScheduleEvent[];
    const profile = value['profile'] as UserProfile;
    const buildingIds = new Set(buildings.map(building => building.id));
    if (events.some(event => (event.source === 'schedule') || (event.buildingId && !buildingIds.has(event.buildingId)))) return false;
    const previous = [this.buildingsStorageKey, this.eventsStorageKey, this.profileStorageKey, this.buildingsMigrationKey]
      .map(key => [key, localStorage.getItem(key)] as const);
    try {
      localStorage.setItem(this.buildingsStorageKey, JSON.stringify(buildings));
      localStorage.setItem(this.eventsStorageKey, JSON.stringify(events));
      localStorage.setItem(this.profileStorageKey, JSON.stringify({
        ...profile,
        initials: computeUserInitials(profile.name),
        avatarUrl: profile.avatarUrl ?? null
      }));
      localStorage.setItem(this.buildingsMigrationKey, '1');
    } catch (error) {
      console.warn('[MockPlannerService] Не вдалося зберегти резервну копію.', error);
      for (const [key, oldValue] of previous) {
        try {
          if (oldValue === null) localStorage.removeItem(key);
          else localStorage.setItem(key, oldValue);
        } catch { /* Сховище може бути недоступним або переповненим. */ }
      }
      return false;
    }

    this.buildings = JSON.parse(JSON.stringify(buildings)) as Building[];
    this.customEvents = JSON.parse(JSON.stringify(events)) as ScheduleEvent[];
    const nextProfile: UserProfile = {
      ...profile,
      initials: computeUserInitials(profile.name),
      avatarUrl: profile.avatarUrl ?? null
    };
    this.buildings$.next([...this.buildings]);
    this.userProfile$.next(nextProfile);
    this.eventsChanged$.next();
    return true;
  }

  private saveEventsToStorage(): void {
    try {
      localStorage.setItem(this.eventsStorageKey, JSON.stringify(this.customEvents));
    } catch {
      // Ігноруємо помилку доступу до localStorage
    }
  }

  private loadStoredSettings(): AppSettings {
    try {
      const raw = localStorage.getItem(this.settingsStorageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isAppSettings(parsed)) return { ...parsed };
        console.warn(`[MockPlannerService] Некоректні дані у ${this.settingsStorageKey}; використано налаштування за замовчуванням.`);
      }
    } catch (error) {
      console.warn(`[MockPlannerService] Не вдалося прочитати ${this.settingsStorageKey}; використано налаштування за замовчуванням.`, error);
    }
    return { ...this.defaultAppSettings };
  }

  private saveSettingsToStorage(settings: AppSettings): void {
    try {
      localStorage.setItem(this.settingsStorageKey, JSON.stringify(settings));
    } catch {
      // Ігноруємо помилку доступу до localStorage
    }
  }

  private loadStoredBuildings(): Building[] {
    try {
      const raw = localStorage.getItem(this.buildingsStorageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed) || !parsed.every(isBuilding)) {
          console.warn(`[MockPlannerService] Некоректні дані у ${this.buildingsStorageKey}; використано демо-об’єкти.`);
          return JSON.parse(JSON.stringify(this.defaultBuildings)) as Building[];
        }
        if (parsed.length === 0) return [];
        const migrated = localStorage.getItem(this.buildingsMigrationKey) === '1';
        if (!migrated) {
          const existing = [...parsed];
          for (const def of this.defaultBuildings) {
            if (!existing.some(b => b.id === def.id || b.name.toLowerCase() === def.name.toLowerCase())) {
              existing.push(JSON.parse(JSON.stringify(def)) as Building);
            }
          }
          localStorage.setItem(this.buildingsStorageKey, JSON.stringify(existing));
          localStorage.setItem(this.buildingsMigrationKey, '1');
          return existing;
        }
        return parsed;
      }
    } catch (error) {
      console.warn(`[MockPlannerService] Не вдалося прочитати ${this.buildingsStorageKey}; використано демо-об’єкти.`, error);
    }
    return JSON.parse(JSON.stringify(this.defaultBuildings)) as Building[];
  }

  private loadStoredAuthState(): boolean {
    try {
      const raw = localStorage.getItem(this.authStorageKey);
      if (raw !== null) {
        return raw !== 'false';
      }
    } catch {
      // За замовчуванням локальна сесія активна
    }
    return true;
  }

  private saveAuthStateToStorage(signedIn: boolean): void {
    try {
      localStorage.setItem(this.authStorageKey, signedIn ? 'true' : 'false');
    } catch {
      // Ігноруємо помилку доступу до localStorage
    }
  }
}
