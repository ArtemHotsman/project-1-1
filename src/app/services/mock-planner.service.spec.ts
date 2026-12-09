import { firstValueFrom } from 'rxjs';
import { MockPlannerService } from './mock-planner.service';
import { getTodayIsoDate } from '../models/planner.models';

describe('MockPlannerService', () => {
  let service: MockPlannerService;

  beforeEach(() => {
    localStorage.clear();
    service = new MockPlannerService();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('includes Буд 4 and Буд 5 in default buildings and migrates legacy storage', async () => {
    const initial = await firstValueFrom(service.getBuildings());
    expect(initial.some(b => b.name === 'Буд 4')).toBe(true);
    expect(initial.some(b => b.name === 'Буд 5')).toBe(true);

    localStorage.clear();
    localStorage.setItem(
      'planner_buildings',
      JSON.stringify([
        {
          id: 'custom-1',
          name: 'Мій корпус',
          address: 'вул. Тестова, 7',
          x: 40,
          y: 40,
          schedules: {}
        }
      ])
    );

    const migratedService = new MockPlannerService();
    const migratedBuildings = await firstValueFrom(migratedService.getBuildings());
    expect(migratedBuildings.some(b => b.id === 'custom-1')).toBe(true);
    expect(migratedBuildings.some(b => b.name === 'Буд 4')).toBe(true);
    expect(migratedBuildings.some(b => b.name === 'Буд 5')).toBe(true);
  });

  it('falls back safely when persisted records are malformed', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    localStorage.setItem('planner_buildings', JSON.stringify([{ id: 'broken' }]));
    localStorage.setItem('planner_events', '{bad json');
    localStorage.setItem('planner_user_profile', JSON.stringify({ name: '   ' }));
    localStorage.setItem('planner_app_settings', JSON.stringify({ theme: 'purple' }));

    const safeService = new MockPlannerService();
    expect((await firstValueFrom(safeService.getBuildings())).length).toBe(5);
    expect(safeService.getAllEventsSnapshot().some(event => event.date === getTodayIsoDate())).toBe(true);
    expect((await firstValueFrom(safeService.getUserProfile())).name).toBe('Артем Гоцман');
    expect(safeService.getAppSettingsSnapshot().theme).toBe('dark');
    expect(warning).toHaveBeenCalled();
    warning.mockRestore();
  });

  it('exports and imports a validated backup and rejects invalid data', () => {
    const backup = service.exportBackup();
    expect(service.importBackup({ ...backup, version: 99 })).toBe(false);
    expect(service.importBackup(backup)).toBe(true);
    expect(service.exportBackup().buildings.length).toBe(5);
  });

  it('provides demo events and work schedules for today', async () => {
    const today = getTodayIsoDate();
    const events = await firstValueFrom(service.getEvents(today, 'all', true));
    expect(events.some(event => event.description.includes('Демонстраційний'))).toBe(true);
    expect(service.getBuildingWorkloadMap(today)['bud-1']?.count).toBeGreaterThan(0);
    service.loadDemoDataForToday();
    expect((await firstValueFrom(service.getEvents(today, 'all', true))).length).toBeGreaterThan(0);
  });

  it('sets hasActiveNow only when the selected map date is today', async () => {
    const today = getTodayIsoDate();
    const pastDate = '2020-01-15';

    await firstValueFrom(service.addBuildingEvent('bud-1', pastDate, '00:00', '23:59', 'Минула подія'));
    await firstValueFrom(service.addBuildingEvent('bud-1', today, '00:00', '23:59', 'Поточна подія'));

    const pastWorkload = service.getBuildingWorkloadMap(pastDate);
    expect(pastWorkload['bud-1']?.count).toBe(1);
    expect(pastWorkload['bud-1']?.hasActiveNow).toBe(false);

    const todayWorkload = service.getBuildingWorkloadMap(today);
    expect(todayWorkload['bud-1']?.count).toBeGreaterThanOrEqual(1);
    expect(todayWorkload['bud-1']?.hasActiveNow).toBe(true);
  });

  it('persists building address on create and update', async () => {
    const created = await firstValueFrom(
      service.createBuilding('Буд 6', '09:00 - 18:00', 'Опис', '2026-11-05', { x: 45, y: 55 }, 'вул. Лісова, 12')
    );
    expect(created.address).toBe('вул. Лісова, 12');

    const updated = await firstValueFrom(
      service.updateBuilding(created.id, 'Буд 6-А', '2026-11-05', '10:00', '17:00', 'Оновлено', 'вул. Польова, 3')
    );
    expect(updated.building.name).toBe('Буд 6-А');
    expect(updated.building.address).toBe('вул. Польова, 3');
  });

  it('updates and deletes custom events and building daily schedules', async () => {
    const added = await firstValueFrom(
      service.addBuildingEvent('bud-1', '2026-11-10', '10:00', '11:30', 'Початкова назва')
    );

    const selfConflict = service.findConflictingEvent('2026-11-10', '10:15', '11:00', undefined, added.id);
    expect(selfConflict).toBeNull();

    const updated = await firstValueFrom(
      service.updateBuildingEvent(added.id, '12:00', '13:30', 'Оновлена подія')
    );
    expect(updated?.startTime).toBe('12:00');
    expect(updated?.endTime).toBe('13:30');
    expect(updated?.description).toBe('Оновлена подія');

    const deletedEvent = await firstValueFrom(service.deleteBuildingEvent(added.id));
    expect(deletedEvent).toBe(true);
    expect(service.getBuildingEventsForDate('bud-1', '2026-11-10').length).toBe(0);

    const deletedSchedule = await firstValueFrom(service.deleteBuildingSchedule('bud-1', '2026-10-03'));
    expect(deletedSchedule).toBe(true);
    const buildingAfter = await firstValueFrom(service.getBuildingById('bud-1'));
    expect(buildingAfter?.schedules['2026-10-03']).toBeUndefined();
    const scheduleAfter = await firstValueFrom(service.getBuildingSchedule('bud-1', '2026-10-03'));
    expect(scheduleAfter?.isDefault).toBe(true);
  });

  it('returns highlighted ISO dates filtered by building', async () => {
    await firstValueFrom(service.addBuildingEvent('bud-2', '2026-12-20', '11:00', '12:00', 'Подія Буд 2'));
    const allDates = service.getDatesWithEvents();
    const bud2Dates = service.getDatesWithEvents('Буд 2');

    expect(allDates).toContain('2026-10-03');
    expect(allDates).toContain('2026-11-01');
    expect(allDates).toContain('2026-12-20');
    expect(bud2Dates).toContain('2026-12-20');
  });

  it('falls back to defaultSchedule without adding it to general schedule or workload', async () => {
    const explicit = await firstValueFrom(service.getBuildingSchedule('bud-1', '2026-10-03'));
    expect(explicit?.isDefault).toBe(false);

    const fallbackDate = '2027-05-15';
    const fallback = await firstValueFrom(service.getBuildingSchedule('bud-1', fallbackDate));
    expect(fallback?.isDefault).toBe(true);
    expect(fallback?.startTime).toBe('09:00');
    expect(fallback?.endTime).toBe('18:00');

    const dayEvents = await firstValueFrom(service.getEvents(fallbackDate, 'all', true));
    expect(dayEvents.length).toBe(0);
    expect(service.getBuildingWorkloadMap(fallbackDate)['bud-1']?.count).toBe(0);
  });

  it('resets buildings and events to defaults', async () => {
    await firstValueFrom(service.createBuilding('Тимчасовий', '09:00 - 12:00', 'Тест', '2026-11-15'));
    await firstValueFrom(service.addBuildingEvent('bud-1', '2026-11-15', '10:00', '11:00', 'Подія'));

    await firstValueFrom(service.resetToDefaultData());

    const buildings = await firstValueFrom(service.getBuildings());
    expect(buildings.some(b => b.name === 'Тимчасовий')).toBe(false);
    expect(buildings.length).toBe(5);
    expect(service.getDataStatsSnapshot().customEventsCount).toBe(0);
  });

  it('manages local auth session and showDailyRoute setting', async () => {
    expect(service.isSignedInSnapshot()).toBe(true);

    await firstValueFrom(service.signOutLocal());
    expect(service.isSignedInSnapshot()).toBe(false);

    const signedProfile = await firstValueFrom(service.signInLocal('Олена Коваль', 'olena@example.com'));
    expect(service.isSignedInSnapshot()).toBe(true);
    expect(signedProfile.name).toBe('Олена Коваль');
    expect(signedProfile.initials).toBe('ОК');

    service.updateShowDailyRoute(false);
    expect(service.getAppSettingsSnapshot().showDailyRoute).toBe(false);
  });

  it('restores a deleted building together with its custom events for Undo', async () => {
    const evt = await firstValueFrom(
      service.addBuildingEvent('bud-1', '2026-12-01', '14:00', '15:00', 'Подія перед видаленням')
    );
    const snapshotBuildings = await firstValueFrom(service.getBuildings());
    const bud1 = snapshotBuildings.find(b => b.id === 'bud-1')!;
    const relatedEvents = service.getCustomEventsForBuildingSnapshot('bud-1');

    await firstValueFrom(service.deleteBuilding('bud-1'));
    expect((await firstValueFrom(service.getBuildings())).some(b => b.id === 'bud-1')).toBe(false);
    expect(service.getBuildingEventsForDate('bud-1', '2026-12-01').length).toBe(0);

    await firstValueFrom(service.restoreBuilding(bud1, relatedEvents));
    expect((await firstValueFrom(service.getBuildings())).some(b => b.id === 'bud-1')).toBe(true);
    expect(service.getBuildingEventsForDate('bud-1', '2026-12-01').some(e => e.id === evt.id)).toBe(true);
  });
});
