import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { Building, BuildingDateSchedule, ScheduleEvent, UserProfile, computeUserInitials, toIsoDate } from '../models/planner.models';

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
  private readonly profileStorageKey = 'planner_user_profile';

  // MOCK DATA: Профіль користувача за замовчуванням
  private readonly defaultUserProfile: UserProfile = {
    initials: 'АГ',
    name: 'Артем Гоцман',
    email: 'kn253_gai@student.ztu.edu.ua'
  };

  private buildings: Building[] = this.loadStoredBuildings();
  private buildings$ = new BehaviorSubject<Building[]>([...this.buildings]);
  private userProfile$ = new BehaviorSubject<UserProfile>(this.loadStoredProfile());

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

    const updatedBuilding = JSON.parse(JSON.stringify(this.buildings[bIndex]));

    this.saveBuildingsToStorage();

    // Оповіщаємо про зміни
    this.buildings$.next([...this.buildings]);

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
    this.saveBuildingsToStorage();
    this.buildings$.next([...this.buildings]);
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

    // 2. Додаємо окремі події з standaloneEvents (наприклад Буд 4, Буд 5 на 2026-11-01)
    this.standaloneEvents.forEach(evt => {
      const evtIso = evt.date.includes('.') ? toIsoDate(evt.date) : evt.date;
      if (evtIso === isoDate) {
        // Перевіряємо, чи немає вже події для цього будинку
        if (!resultEvents.some(r => r.buildingId === evt.buildingId || r.buildingName === evt.buildingName)) {
          resultEvents.push({ ...evt, date: isoDate });
        }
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
}
