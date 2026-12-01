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
  isTimeWithinInterval,
  toIsoDate
} from '../models/planner.models';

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
    }
  ];

  // MOCK DATA: Додаткові статичні події для макета Figma (Буд 4, Буд 5 на 01.11.2026)
  private standaloneEvents: ScheduleEvent[] = [
    {
      id: 'evt-4',
      time: '14:00',
      buildingName: 'Буд 4',
      date: '2026-11-01',
      description: '...',
      buildingId: 'bud-4',
      startTime: '14:00',
      endTime: '17:00'
    },
    {
      id: 'evt-5',
      time: '16:30',
      buildingName: 'Буд 5',
      date: '2026-11-01',
      description: '...',
      buildingId: 'bud-5',
      startTime: '16:30',
      endTime: '18:30'
    }
  ];

  private readonly buildingsStorageKey = 'planner_buildings';
  private readonly eventsStorageKey = 'planner_events';
  private readonly profileStorageKey = 'planner_user_profile';
  private readonly settingsStorageKey = 'planner_app_settings';

  // MOCK DATA: Профіль користувача за замовчуванням
  private readonly defaultUserProfile: UserProfile = {
    initials: 'АГ',
    name: 'Артем Гоцман',
    email: 'kn253_gai@student.ztu.edu.ua'
  };

  // MOCK DATA: Налаштування застосунку за замовчуванням
  private readonly defaultAppSettings: AppSettings = {
    theme: 'dark',
    notificationsEnabled: false
  };

  private buildings: Building[] = this.loadStoredBuildings();
  private customEvents: ScheduleEvent[] = this.loadStoredEvents();
  private buildings$ = new BehaviorSubject<Building[]>([...this.buildings]);
  private eventsChanged$ = new BehaviorSubject<void>(undefined);
  private userProfile$ = new BehaviorSubject<UserProfile>(this.loadStoredProfile());
  private appSettings$ = new BehaviorSubject<AppSettings>(this.loadStoredSettings());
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

  // Отримання розкладу для будинку на конкретну ISO-дату
  getBuildingSchedule(buildingId: string, isoDate: string): Observable<BuildingDateSchedule | null> {
    const building = this.buildings.find(b => b.id === buildingId);
    if (!building) return of(null);

    const schedule = building.schedules[isoDate] || null;
    return of(schedule ? { ...schedule } : null);
  }

  // Оновлення будинку (назви) та збереження розкладу на ISO-дату
  updateBuilding(
    buildingId: string,
    name: string,
    isoDate: string,
    startTime: string,
    endTime: string,
    notes: string
  ): Observable<{ building: Building; schedule: BuildingDateSchedule }> {
    const bIndex = this.buildings.findIndex(b => b.id === buildingId);
    if (bIndex === -1) {
      throw new Error('Будинок не знайдено');
    }

    const cleanName = name.trim() || this.buildings[bIndex].name;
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

    // Оновлюємо ім'я та запис у словнику schedules
    this.buildings[bIndex] = {
      ...this.buildings[bIndex],
      name: cleanName,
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
    isoDate: string = '2026-10-03',
    customCoords?: { x: number; y: number }
  ): Observable<Building> {
    const cleanName = name.trim() || `Буд ${this.buildings.length + 1}`;
    const cleanDate = isoDate.trim() || '2026-10-03';
    const { startTime, endTime } = this.parseWorkSchedule(workSchedule);
    const cleanNotes = notes.trim();
    const fallbackCoords = this.getNextBuildingCoordinates();
    const coords = customCoords && Number.isFinite(customCoords.x) && Number.isFinite(customCoords.y)
      ? { x: this.clampCoord(customCoords.x), y: this.clampCoord(customCoords.y) }
      : fallbackCoords;

    const newBuilding: Building = {
      id: `bud-${Date.now()}`,
      name: cleanName,
      address: '',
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

  // Повертає всі події (з графіків будинків, додані користувачем та standaloneEvents)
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
          endTime: schedule.endTime
        });
      });
    });

    this.customEvents.forEach(evt => {
      const building = this.buildings.find(b => b.id === evt.buildingId);
      allEvents.push({
        ...evt,
        buildingName: building ? building.name : evt.buildingName
      });
    });

    this.standaloneEvents.forEach(evt => {
      const evtIso = evt.date.includes('.') ? toIsoDate(evt.date) : evt.date;
      if (!allEvents.some(r => r.date === evtIso && (r.buildingId === evt.buildingId || r.buildingName === evt.buildingName))) {
        allEvents.push({ ...evt, date: evtIso });
      }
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
          endTime: schedule.endTime
        });
      }
    });

    // 2. Додаємо події, створені користувачем для цієї дати
    this.customEvents.forEach(evt => {
      if (evt.date === isoDate) {
        const building = this.buildings.find(b => b.id === evt.buildingId);
        resultEvents.push({
          ...evt,
          buildingName: building ? building.name : evt.buildingName
        });
      }
    });

    // 3. Додаємо окремі події з standaloneEvents (наприклад Буд 4, Буд 5 на 2026-11-01)
    this.standaloneEvents.forEach(evt => {
      const evtIso = evt.date.includes('.') ? toIsoDate(evt.date) : evt.date;
      if (evtIso === isoDate) {
        // Перевіряємо, чи немає вже події для цього будинку
        if (!resultEvents.some(r => r.buildingId === evt.buildingId || r.buildingName === evt.buildingName)) {
          resultEvents.push({ ...evt, date: isoDate });
        }
      }
    });

    // 4. Фільтрація за будинком
    let filtered = resultEvents;
    if (buildingNameFilter && buildingNameFilter !== 'all') {
      filtered = filtered.filter(e => e.buildingName.toLowerCase() === buildingNameFilter.toLowerCase());
    }

    // 5. Сортування за часом
    filtered.sort((a, b) => {
      const cmp = a.time.localeCompare(b.time);
      return sortAsc ? cmp : -cmp;
    });

    return of(filtered);
  }

  // Отримання користувацьких подій конкретного будинку на конкретну дату
  getBuildingEventsForDate(buildingId: string, isoDate: string): ScheduleEvent[] {
    return this.customEvents
      .filter(evt => evt.buildingId === buildingId && evt.date === isoDate)
      .sort((a, b) => (a.startTime || a.time).localeCompare(b.startTime || b.time));
  }

  // Перевірка перетину часу з подіями в інших будинках на ту саму дату
  findConflictingEvent(
    isoDate: string,
    startTime: string,
    endTime: string,
    excludeBuildingId?: string
  ): ScheduleEvent | null {
    const cleanDate = isoDate.includes('.') ? toIsoDate(isoDate) : isoDate;
    const sameDayEvents = this.getAllEventsSnapshot().filter(evt => evt.date === cleanDate);

    for (const evt of sameDayEvents) {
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
      description: cleanTitle
    };

    this.customEvents = [...this.customEvents, newEvent];
    this.saveEventsToStorage();
    this.eventsChanged$.next();

    return of({ ...newEvent });
  }

  // Розрахунок завантаженості кожного будинку на вибрану дату (кількість подій + чи активна подія зараз)
  getBuildingWorkloadMap(isoDate: string): Record<string, BuildingWorkloadInfo> {
    const nowHHMM = getCurrentTimeHHMM();
    const map: Record<string, BuildingWorkloadInfo> = {};

    this.buildings.forEach(building => {
      let count = 0;
      let hasActiveNow = false;

      const schedule = building.schedules[isoDate];
      if (schedule) {
        count += 1;
        if (isTimeWithinInterval(nowHHMM, schedule.startTime, schedule.endTime)) {
          hasActiveNow = true;
        }
      }

      const dayCustomEvents = this.customEvents.filter(
        evt => evt.buildingId === building.id && evt.date === isoDate
      );
      count += dayCustomEvents.length;
      for (const evt of dayCustomEvents) {
        if (isTimeWithinInterval(nowHHMM, evt.startTime || evt.time, evt.endTime)) {
          hasActiveNow = true;
          break;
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
        const parsed = JSON.parse(raw) as Partial<UserProfile>;
        const name = typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : this.defaultUserProfile.name;
        const email = typeof parsed.email === 'string' && parsed.email.trim()
          ? parsed.email.trim()
          : this.defaultUserProfile.email;
        const avatarUrl = typeof parsed.avatarUrl === 'string' && parsed.avatarUrl.startsWith('data:image/')
          ? parsed.avatarUrl
          : null;
        return {
          name,
          email,
          initials: computeUserInitials(name),
          avatarUrl
        };
      }
    } catch {
      // Повертаємо профіль за замовчуванням при помилці читання localStorage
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

  private loadStoredBuildings(): Building[] {
    try {
      const raw = localStorage.getItem(this.buildingsStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Повертаємо mock-дані за замовчуванням при помилці читання localStorage
    }

    return JSON.parse(JSON.stringify(this.defaultBuildings));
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
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Повертаємо порожній масив при помилці читання localStorage
    }

    return [];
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
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        return {
          theme: parsed.theme === 'light' ? 'light' : 'dark',
          notificationsEnabled: Boolean(parsed.notificationsEnabled)
        };
      }
    } catch {
      // Повертаємо налаштування за замовчуванням при помилці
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
}
