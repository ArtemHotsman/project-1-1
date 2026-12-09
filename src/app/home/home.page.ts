import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { AlertController, ToastController, ViewDidEnter } from '@ionic/angular';
import { Subscription, take } from 'rxjs';
import {
  Building,
  BuildingDateSchedule,
  BuildingWorkloadInfo,
  MapFocusRequest,
  ScheduleEvent,
  getTodayIsoDate,
  parseTimeToMinutes,
  shiftIsoDate,
  toDisplayDate
} from '../models/planner.models';
import { MockPlannerService } from '../services/mock-planner.service';
import { NativePlatformService } from '../services/native-platform.service';

interface RouteSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
  angleDeg: number;
}

type ConstructorUndoAction =
  | { type: 'move'; buildingId: string; buildingName: string; prevX: number; prevY: number }
  | { type: 'delete'; building: Building; events: ScheduleEvent[] };

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: false,
})
export class HomePage implements OnInit, OnDestroy, ViewDidEnter {

  private plannerService = inject(MockPlannerService);
  private nativePlatform = inject(NativePlatformService);
  private toastCtrl = inject(ToastController);
  private alertCtrl = inject(AlertController);

  @ViewChild('mapViewport') mapViewportRef?: ElementRef<HTMLDivElement>;

  buildings: Building[] = [];
  filteredBuildings: Building[] = [];
  selectedBuilding: Building | null = null;
  isBottomSheetOpen = false;
  searchQuery = '';

  // Поточна дата карти (для індикаторів завантаженості та бейджів)
  currentMapIsoDate = getTodayIsoDate();
  todayIsoDate = getTodayIsoDate();
  isMapDatePickerOpen = false;
  workloadMap: Record<string, BuildingWorkloadInfo> = {};
  mapHighlightedDates: Array<{ date: string; textColor: string; backgroundColor: string }> = [];
  cardHighlightedDates: Array<{ date: string; textColor: string; backgroundColor: string }> = [];

  // Стан візуального маршруту дня на карті
  showDailyRoute = true;
  routeSegments: RouteSegment[] = [];
  routeStopLabels: Record<string, string> = {};
  routeStopsCount = 0;

  // Підсвічування будинку при переході з розкладу
  highlightedBuildingId: string | null = null;
  isProgrammaticPan = false;
  private highlightTimer?: ReturnType<typeof setTimeout>;
  private panTimer?: ReturnType<typeof setTimeout>;
  private pendingFocusRequest: MapFocusRequest | null = null;

  // Стан режиму конструктора (перетягування будинків на карті, сітка 2.5% та Undo)
  isConstructorMode = false;
  snapToGrid = true;
  constructorUndoStack: ConstructorUndoAction[] = [];
  draggingBuildingId: string | null = null;
  private draggingBuildingPointerId: number | null = null;
  private dragBuildingStartX = 0;
  private dragBuildingStartY = 0;
  private dragBuildingInitialX = 0;
  private dragBuildingInitialY = 0;
  private draggedBuildingRef: Building | null = null;

  // Стан дати та розкладу для картки об'єкта
  currentCardIsoDate = getTodayIsoDate();
  currentSchedule: BuildingDateSchedule | null = null;
  currentBuildingEvents: ScheduleEvent[] = [];
  isCardDatePickerOpen = false;
  isEditDatePickerOpen = false;

  // Компактна форма додавання / редагування події з картки об'єкта
  isAddingEvent = false;
  editingEventId: string | null = null;
  newEventStartTime = '10:00';
  newEventEndTime = '11:00';
  newEventTitle = '';
  eventValidationError = '';
  conflictWarningEvent: ScheduleEvent | null = null;

  // Стан режиму редагування об'єкта
  isEditing = false;
  editName = '';
  editAddress = '';
  editIsoDate = getTodayIsoDate();
  editStartTime = '09:00';
  editEndTime = '18:00';
  editNotes = '';

  // Стан режиму створення нового об'єкта
  isCreateModalOpen = false;
  createName = '';
  createAddress = '';
  createSchedule = '09:00 - 18:00';
  createNotes = '';
  createX = 50;
  createY = 50;
  createValidationError = '';

  // Керування інтерактивною картою-заглушкою (Pan & Zoom)
  zoomLevel = 1.0;
  panX = 0;
  panY = 0;
  isDragging = false;
  hasPanned = false;

  private isPointerDown = false;
  private activePointerId: number | null = null;
  private pointerCaptureTarget: HTMLElement | null = null;
  private startX = 0;
  private startY = 0;
  private initialPanX = 0;
  private initialPanY = 0;

  private subscriptions = new Subscription();
  private workloadRefreshInterval?: ReturnType<typeof setInterval>;

  // Експорт утиліти для використання у шаблоні
  toDisplay = toDisplayDate;

  ngOnInit() {
    this.todayIsoDate = getTodayIsoDate();
    this.currentMapIsoDate = this.todayIsoDate;
    this.currentCardIsoDate = this.todayIsoDate;
    this.loadBuildings();

    this.subscriptions.add(
      this.plannerService.getEventsChanged().subscribe(() => {
        this.refreshWorkloadMap();
        this.loadScheduleForCurrentCardDate();
      })
    );

    this.subscriptions.add(
      this.plannerService.getAppSettings().subscribe(settings => {
        this.showDailyRoute = settings.showDailyRoute;
        this.refreshDailyRoute();
      })
    );

    this.subscriptions.add(
      this.plannerService.getMapFocusRequests().subscribe(req => {
        this.pendingFocusRequest = req;
        // Якщо viewport вже доступний (вкладка активна), фокусуємось одразу
        if (this.mapViewportRef?.nativeElement && this.mapViewportRef.nativeElement.clientWidth > 0) {
          this.applyPendingFocusRequest();
        }
      })
    );

    this.workloadRefreshInterval = setInterval(() => {
      this.todayIsoDate = getTodayIsoDate();
      this.refreshWorkloadMap();
    }, 30000);
  }

  ionViewDidEnter() {
    this.refreshWorkloadMap();
    if (this.pendingFocusRequest) {
      this.applyPendingFocusRequest();
    }
  }

  @HostListener('window:resize')
  onWindowResize() {
    this.refreshDailyRoute();
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
    if (this.workloadRefreshInterval) {
      clearInterval(this.workloadRefreshInterval);
    }
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
    }
    if (this.panTimer) {
      clearTimeout(this.panTimer);
    }
  }

  loadBuildings() {
    this.subscriptions.add(
      this.plannerService.getBuildings().subscribe(data => {
        this.buildings = data;
        this.applySearchFilter();
        this.refreshWorkloadMap();
        // Оновлюємо вибраний об'єкт, якщо він уже відкритий
        if (this.selectedBuilding) {
          const updated = data.find(b => b.id === this.selectedBuilding?.id);
          if (updated) {
            this.selectedBuilding = { ...updated };
            this.loadScheduleForCurrentCardDate();
          }
        }
      })
    );
  }

  refreshWorkloadMap() {
    this.workloadMap = this.plannerService.getBuildingWorkloadMap(this.currentMapIsoDate);
    this.refreshHighlightedDates();
    this.refreshDailyRoute();
  }

  toggleDailyRoute() {
    const next = !this.showDailyRoute;
    this.plannerService.updateShowDailyRoute(next);
    void this.nativePlatform.impactLight();
  }

  refreshDailyRoute() {
    this.plannerService.getEvents(this.currentMapIsoDate, 'all', true).pipe(take(1)).subscribe(events => {
      const orderedBuildings: Building[] = [];

      for (const evt of events) {
        const matched = this.filteredBuildings.find(b =>
          (evt.buildingId && b.id === evt.buildingId) ||
          b.name.toLowerCase() === evt.buildingName.toLowerCase()
        );
        if (!matched) {
          continue;
        }
        const prev = orderedBuildings[orderedBuildings.length - 1];
        if (!prev || prev.id !== matched.id) {
          orderedBuildings.push(matched);
        }
      }

      this.routeStopsCount = orderedBuildings.length;

      if (!this.showDailyRoute || orderedBuildings.length < 2) {
        this.routeSegments = [];
        this.routeStopLabels = {};
        return;
      }

      const stopOrders = new Map<string, number[]>();
      orderedBuildings.forEach((b, index) => {
        const list = stopOrders.get(b.id) || [];
        list.push(index + 1);
        stopOrders.set(b.id, list);
      });

      const nextLabels: Record<string, string> = {};
      stopOrders.forEach((orders, id) => {
        nextLabels[id] = orders.join(', ');
      });
      this.routeStopLabels = nextLabels;

      const viewportEl = this.mapViewportRef?.nativeElement;
      const width = viewportEl?.clientWidth || window.innerWidth || 1;
      const height = viewportEl?.clientHeight || window.innerHeight || 1;

      const nextSegments: RouteSegment[] = [];
      for (let i = 0; i < orderedBuildings.length - 1; i++) {
        const from = orderedBuildings[i];
        const to = orderedBuildings[i + 1];
        const dxPx = ((to.x - from.x) / 100) * width;
        const dyPx = ((to.y - from.y) / 100) * height;
        const angleDeg = (Math.atan2(dyPx, dxPx) * 180) / Math.PI;
        nextSegments.push({
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
          midX: (from.x + to.x) / 2,
          midY: (from.y + to.y) / 2,
          angleDeg
        });
      }
      this.routeSegments = nextSegments;
    });
  }

  private refreshHighlightedDates() {
    const mapDates = this.plannerService.getDatesWithEvents();
    this.mapHighlightedDates = this.toDatetimeHighlights(mapDates);

    if (this.selectedBuilding) {
      const cardDates = this.plannerService.getDatesWithEvents(undefined, this.selectedBuilding.id);
      this.cardHighlightedDates = this.toDatetimeHighlights(cardDates);
    } else {
      this.cardHighlightedDates = [];
    }
  }

  private toDatetimeHighlights(dates: string[]): Array<{ date: string; textColor: string; backgroundColor: string }> {
    return dates.map(date => ({
      date,
      textColor: 'var(--app-primary-text, #F4F4F5)',
      backgroundColor: 'rgba(99, 102, 241, 0.24)'
    }));
  }

  // Навігація дати на карті (компактний чіп під пошуком)
  prevMapDay() {
    this.currentMapIsoDate = shiftIsoDate(this.currentMapIsoDate, -1);
    this.refreshWorkloadMap();
  }

  nextMapDay() {
    this.currentMapIsoDate = shiftIsoDate(this.currentMapIsoDate, 1);
    this.refreshWorkloadMap();
  }

  openMapDatePicker() {
    this.isMapDatePickerOpen = true;
  }

  onMapDateChange(event: CustomEvent) {
    const val = event?.detail?.value;
    if (val) {
      this.currentMapIsoDate = typeof val === 'string' ? val.split('T')[0] : val[0].split('T')[0];
      this.refreshWorkloadMap();
    }
    this.isMapDatePickerOpen = false;
  }

  selectTodayOnMap() {
    this.todayIsoDate = getTodayIsoDate();
    this.currentMapIsoDate = this.todayIsoDate;
    this.refreshWorkloadMap();
  }

  private applyPendingFocusRequest() {
    const req = this.pendingFocusRequest;
    if (!req) return;
    this.pendingFocusRequest = null;

    if (req.isoDate) {
      this.currentMapIsoDate = req.isoDate;
      this.currentCardIsoDate = req.isoDate;
      this.refreshWorkloadMap();
    }

    const target = this.buildings.find(b =>
      (req.buildingId && b.id === req.buildingId) ||
      b.name.toLowerCase() === req.buildingName.toLowerCase()
    );

    if (!target) {
      void this.showToast(`Об'єкт «${req.buildingName}» відсутній на карті`);
      return;
    }

    // Якщо активний пошуковий фільтр приховав будинок — очищуємо пошук
    if (this.searchQuery && !this.filteredBuildings.some(b => b.id === target.id)) {
      this.searchQuery = '';
      this.applySearchFilter();
    }

    if (this.isBottomSheetOpen) {
      this.closeBottomSheet();
    }

    this.panToBuilding(target);
    this.highlightBuildingMarker(target.id);
  }

  panToBuilding(building: Building) {
    const viewportEl = this.mapViewportRef?.nativeElement;
    const width = viewportEl?.clientWidth || window.innerWidth;
    const height = viewportEl?.clientHeight || window.innerHeight;

    this.isProgrammaticPan = true;
    this.panX = Math.round(((50 - building.x) / 100) * width * this.zoomLevel);
    this.panY = Math.round(((50 - building.y) / 100) * height * this.zoomLevel);

    if (this.panTimer) {
      clearTimeout(this.panTimer);
    }
    this.panTimer = setTimeout(() => {
      this.isProgrammaticPan = false;
    }, 620);
  }

  private highlightBuildingMarker(buildingId: string) {
    this.highlightedBuildingId = buildingId;
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
    }
    this.highlightTimer = setTimeout(() => {
      this.highlightedBuildingId = null;
    }, 2800);
  }

  onSearch(event: Event) {
    const target = event.target as HTMLInputElement | null;
    this.searchQuery = (target?.value || '').trim().toLowerCase();
    this.applySearchFilter();
  }

  private applySearchFilter() {
    if (!this.searchQuery) {
      this.filteredBuildings = [...this.buildings];
    } else {
      this.filteredBuildings = this.buildings.filter(b =>
        b.name.toLowerCase().includes(this.searchQuery) ||
        (b.address || '').toLowerCase().includes(this.searchQuery)
      );
    }
    this.refreshDailyRoute();
  }

  getBuildingsCounterText(): string {
    const count = this.filteredBuildings.length;
    const mod100 = count % 100;
    const mod10 = count % 10;
    let noun = 'будинків';

    if (mod100 < 11 || mod100 > 14) {
      if (mod10 === 1) {
        noun = 'будинок';
      } else if (mod10 >= 2 && mod10 <= 4) {
        noun = 'будинки';
      }
    }

    return `${count} ${noun} на карті`;
  }

  // Обробка переміщення карти (Pan / Drag) без перехоплення кліку на маркерах
  onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;

    this.isPointerDown = true;
    this.isDragging = false;
    this.hasPanned = false;
    this.isProgrammaticPan = false;
    this.activePointerId = event.pointerId;
    this.pointerCaptureTarget = event.currentTarget as HTMLElement;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.initialPanX = this.panX;
    this.initialPanY = this.panY;
  }

  onPointerMove(event: PointerEvent) {
    if (!this.isPointerDown || event.pointerId !== this.activePointerId) return;

    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;

    if (!this.hasPanned) {
      if (Math.hypot(dx, dy) <= 6) {
        return;
      }

      this.hasPanned = true;
      this.isDragging = true;

      if (this.pointerCaptureTarget && this.pointerCaptureTarget.setPointerCapture) {
        try {
          this.pointerCaptureTarget.setPointerCapture(event.pointerId);
        } catch {
          // Fallback
        }
      }
    }

    this.panX = Math.round(this.initialPanX + dx);
    this.panY = Math.round(this.initialPanY + dy);
  }

  onPointerUp(event: PointerEvent) {
    if (!this.isPointerDown || event.pointerId !== this.activePointerId) return;

    const wasPanned = this.hasPanned;
    this.isPointerDown = false;
    this.isDragging = false;

    if (this.pointerCaptureTarget && this.pointerCaptureTarget.hasPointerCapture?.(event.pointerId)) {
      try {
        this.pointerCaptureTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Fallback
      }
    }

    this.activePointerId = null;
    this.pointerCaptureTarget = null;

    if (wasPanned) {
      setTimeout(() => {
        this.hasPanned = false;
      }, 60);
    } else {
      this.hasPanned = false;
    }
  }

  onWheel(event: WheelEvent) {
    if (event.deltaY < 0) {
      this.zoomIn();
    } else if (event.deltaY > 0) {
      this.zoomOut();
    }
  }

  // Перемикання режиму конструктора
  toggleConstructorMode() {
    this.isConstructorMode = !this.isConstructorMode;
    void this.nativePlatform.impactLight();
    if (this.isConstructorMode && this.isBottomSheetOpen) {
      this.closeBottomSheet();
    }
    if (!this.isConstructorMode) {
      this.draggingBuildingId = null;
      this.draggingBuildingPointerId = null;
      this.draggedBuildingRef = null;
    }
  }

  toggleSnapToGrid() {
    this.snapToGrid = !this.snapToGrid;
    void this.nativePlatform.impactLight();
  }

  undoConstructorAction() {
    const action = this.constructorUndoStack.pop();
    if (!action) return;

    if (action.type === 'move') {
      this.plannerService
        .updateBuildingCoordinates(action.buildingId, action.prevX, action.prevY)
        .subscribe(() => {
          this.refreshDailyRoute();
          void this.nativePlatform.impactMedium();
          void this.showToast(`Переміщення «${action.buildingName}» скасовано`);
        });
      return;
    }

    this.plannerService.restoreBuilding(action.building, action.events).subscribe(() => {
      this.refreshWorkloadMap();
      this.syncRemindersIfEnabled();
      void this.nativePlatform.impactMedium();
      void this.showToast(`Об'єкт «${action.building.name}» відновлено`);
    });
  }

  // Перетягування конкретного будинку в режимі конструктора
  onBuildingPointerDown(event: PointerEvent, building: Building) {
    if (!this.isConstructorMode || event.button !== 0) return;

    event.stopPropagation();
    event.preventDefault();

    void this.nativePlatform.impactLight();

    this.draggingBuildingId = building.id;
    this.draggingBuildingPointerId = event.pointerId;
    this.dragBuildingStartX = event.clientX;
    this.dragBuildingStartY = event.clientY;
    this.dragBuildingInitialX = building.x;
    this.dragBuildingInitialY = building.y;
    this.draggedBuildingRef = building;

    const target = event.currentTarget as HTMLElement;
    if (target && target.setPointerCapture) {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        // Fallback
      }
    }
  }

  onBuildingPointerMove(event: PointerEvent) {
    if (
      !this.isConstructorMode ||
      !this.draggingBuildingId ||
      !this.draggedBuildingRef ||
      event.pointerId !== this.draggingBuildingPointerId
    ) {
      return;
    }

    const viewportEl = this.mapViewportRef?.nativeElement;
    const width = viewportEl?.clientWidth || window.innerWidth;
    const height = viewportEl?.clientHeight || window.innerHeight;

    const dx = event.clientX - this.dragBuildingStartX;
    const dy = event.clientY - this.dragBuildingStartY;

    const deltaXPercent = (dx / (width * this.zoomLevel)) * 100;
    const deltaYPercent = (dy / (height * this.zoomLevel)) * 100;

    this.draggedBuildingRef.x = this.applyGridSnap(this.dragBuildingInitialX + deltaXPercent);
    this.draggedBuildingRef.y = this.applyGridSnap(this.dragBuildingInitialY + deltaYPercent);
    this.refreshDailyRoute();
  }

  onBuildingPointerUp(event: PointerEvent) {
    if (
      !this.draggingBuildingId ||
      !this.draggedBuildingRef ||
      event.pointerId !== this.draggingBuildingPointerId
    ) {
      return;
    }

    const target = event.currentTarget as HTMLElement;
    if (target && target.hasPointerCapture?.(event.pointerId)) {
      try {
        target.releasePointerCapture(event.pointerId);
      } catch {
        // Fallback
      }
    }

    const updatedId = this.draggingBuildingId;
    const buildingName = this.draggedBuildingRef.name;
    const prevX = this.dragBuildingInitialX;
    const prevY = this.dragBuildingInitialY;
    const finalX = this.applyGridSnap(this.draggedBuildingRef.x);
    const finalY = this.applyGridSnap(this.draggedBuildingRef.y);

    this.draggedBuildingRef.x = finalX;
    this.draggedBuildingRef.y = finalY;
    this.draggingBuildingId = null;
    this.draggingBuildingPointerId = null;
    this.draggedBuildingRef = null;

    if (finalX !== prevX || finalY !== prevY) {
      this.constructorUndoStack.push({
        type: 'move',
        buildingId: updatedId,
        buildingName,
        prevX,
        prevY
      });
    }

    void this.nativePlatform.impactMedium();
    this.plannerService.updateBuildingCoordinates(updatedId, finalX, finalY).subscribe();
  }

  private applyGridSnap(val: number): number {
    if (!this.snapToGrid) {
      return this.clampPercent(val);
    }
    const stepped = Math.round(val / 2.5) * 2.5;
    return this.clampPercent(stepped);
  }

  private clampPercent(val: number): number {
    return Math.round(Math.min(95, Math.max(5, val)) * 10) / 10;
  }

  // Вибір будинку та відкриття/перемикання Bottom Sheet
  selectBuilding(building: Building) {
    if (this.isConstructorMode || this.hasPanned) return;
    this.selectedBuilding = { ...building };
    this.isEditing = false;
    this.resetAddEventForm();

    // Синхронізуємо дату картки з поточною датою карти або першою доступною датою будинку
    const dates = Object.keys(building.schedules || {});
    if (dates.includes(this.currentMapIsoDate) || this.plannerService.getBuildingEventsForDate(building.id, this.currentMapIsoDate).length > 0) {
      this.currentCardIsoDate = this.currentMapIsoDate;
    } else if (dates.length > 0 && !dates.includes(this.currentCardIsoDate)) {
      this.currentCardIsoDate = dates[0];
    } else if (dates.length === 0) {
      this.currentCardIsoDate = this.currentMapIsoDate;
    }

    this.loadScheduleForCurrentCardDate();
    this.refreshHighlightedDates();
    this.isBottomSheetOpen = true;
  }

  // Завантаження розкладу та подій вибраного будинку для поточної дати
  loadScheduleForCurrentCardDate() {
    if (!this.selectedBuilding) return;
    const buildingId = this.selectedBuilding.id;
    this.plannerService
      .getBuildingSchedule(buildingId, this.currentCardIsoDate)
      .subscribe(schedule => {
        this.currentSchedule = schedule;
      });
    this.currentBuildingEvents = this.plannerService.getBuildingEventsForDate(buildingId, this.currentCardIsoDate);
  }

  // Гортання дати на картці вліво (-1 день)
  prevCardDay() {
    this.currentCardIsoDate = shiftIsoDate(this.currentCardIsoDate, -1);
    this.resetAddEventForm();
    this.loadScheduleForCurrentCardDate();
  }

  // Гортання дати на картці вправо (+1 день)
  nextCardDay() {
    this.currentCardIsoDate = shiftIsoDate(this.currentCardIsoDate, 1);
    this.resetAddEventForm();
    this.loadScheduleForCurrentCardDate();
  }

  // Вибір дати через ion-datetime у режимі перегляду
  openCardDatePicker() {
    this.isCardDatePickerOpen = true;
  }

  onCardDateChange(event: CustomEvent) {
    const val = event?.detail?.value;
    if (val) {
      this.currentCardIsoDate = typeof val === 'string' ? val.split('T')[0] : val[0].split('T')[0];
      this.resetAddEventForm();
      this.loadScheduleForCurrentCardDate();
    }
    this.isCardDatePickerOpen = false;
  }

  // Закриття Bottom Sheet
  closeBottomSheet() {
    this.isBottomSheetOpen = false;
    this.isEditing = false;
    this.resetAddEventForm();
    this.isCardDatePickerOpen = false;
    this.isEditDatePickerOpen = false;
    setTimeout(() => {
      if (!this.isBottomSheetOpen) {
        this.selectedBuilding = null;
      }
    }, 360);
  }

  // Керування компактною формою додавання / редагування події з картки об'єкта
  openAddEventForm() {
    this.isAddingEvent = true;
    this.editingEventId = null;
    this.newEventStartTime = '10:00';
    this.newEventEndTime = '11:00';
    this.newEventTitle = '';
    this.eventValidationError = '';
    this.conflictWarningEvent = null;
  }

  editBuildingEvent(evt: ScheduleEvent) {
    this.isAddingEvent = true;
    this.editingEventId = evt.id;
    this.newEventStartTime = evt.startTime || evt.time || '10:00';
    this.newEventEndTime = evt.endTime || '11:00';
    this.newEventTitle = evt.description || '';
    this.eventValidationError = '';
    this.conflictWarningEvent = null;
    void this.nativePlatform.impactLight();
  }

  cancelAddEventForm() {
    this.resetAddEventForm();
  }

  onNewEventFieldChange() {
    this.eventValidationError = '';
    this.conflictWarningEvent = null;
  }

  private resetAddEventForm() {
    this.isAddingEvent = false;
    this.editingEventId = null;
    this.eventValidationError = '';
    this.conflictWarningEvent = null;
  }

  saveBuildingEvent(forceSave: boolean = false) {
    if (!this.selectedBuilding) return;

    const cleanTitle = this.newEventTitle.trim();
    if (!cleanTitle) {
      this.eventValidationError = 'Введіть назву або опис події';
      return;
    }
    if (cleanTitle.length > 120) {
      this.eventValidationError = 'Опис події має містити не більше 120 символів';
      return;
    }

    const startMin = parseTimeToMinutes(this.newEventStartTime);
    const endMin = parseTimeToMinutes(this.newEventEndTime);
    if (startMin === null || endMin === null || endMin <= startMin) {
      this.eventValidationError = 'Час завершення має бути пізнішим за час початку';
      return;
    }

    if (!forceSave) {
      const conflict = this.plannerService.findConflictingEvent(
        this.currentCardIsoDate,
        this.newEventStartTime,
        this.newEventEndTime,
        this.selectedBuilding.id,
        this.editingEventId ?? undefined
      );

      if (conflict) {
        this.conflictWarningEvent = conflict;
        void this.nativePlatform.impactLight();
        return;
      }
    }

    const isUpdating = Boolean(this.editingEventId);
    const save$ = this.editingEventId
      ? this.plannerService.updateBuildingEvent(
          this.editingEventId,
          this.newEventStartTime,
          this.newEventEndTime,
          cleanTitle
        )
      : this.plannerService.addBuildingEvent(
          this.selectedBuilding.id,
          this.currentCardIsoDate,
          this.newEventStartTime,
          this.newEventEndTime,
          cleanTitle
        );

    save$.subscribe(() => {
      this.currentMapIsoDate = this.currentCardIsoDate;
      this.resetAddEventForm();
      this.loadScheduleForCurrentCardDate();
      this.refreshWorkloadMap();
      void this.nativePlatform.impactLight();
      this.syncRemindersIfEnabled();
      void this.showToast(isUpdating ? 'Подію оновлено' : 'Подію додано до розкладу');
    });
  }

  async confirmDeleteBuildingEvent(evt: ScheduleEvent) {
    const alert = await this.alertCtrl.create({
      header: 'Видалити подію?',
      message: `Подію «${evt.description}» (${evt.startTime || evt.time}) буде видалено з розкладу.`,
      cssClass: 'dark-alert',
      buttons: [
        { text: 'Скасувати', role: 'cancel' },
        {
          text: 'Видалити',
          role: 'destructive',
          cssClass: 'alert-btn-danger',
          handler: () => {
            this.plannerService.deleteBuildingEvent(evt.id).subscribe(deleted => {
              if (!deleted) return;
              if (this.editingEventId === evt.id) {
                this.resetAddEventForm();
              }
              this.loadScheduleForCurrentCardDate();
              this.refreshWorkloadMap();
              void this.nativePlatform.impactMedium();
              this.syncRemindersIfEnabled();
              void this.showToast('Подію видалено');
            });
          }
        }
      ]
    });
    await alert.present();
  }

  private syncRemindersIfEnabled() {
    if (this.plannerService.getAppSettingsSnapshot().notificationsEnabled) {
      void this.nativePlatform.syncEventReminders(
        this.plannerService.getAllEventsSnapshot(),
        true
      );
    }
  }

  resolveConflictByChangingTime() {
    this.conflictWarningEvent = null;
  }

  // Перехід у режим редагування
  startEditing() {
    if (!this.selectedBuilding) return;
    this.resetAddEventForm();
    this.editName = this.selectedBuilding.name;
    this.editAddress = this.selectedBuilding.address || '';
    this.editIsoDate = this.currentCardIsoDate;

    if (this.currentSchedule) {
      this.editStartTime = this.currentSchedule.startTime || '09:00';
      this.editEndTime = this.currentSchedule.endTime || '18:00';
      this.editNotes = this.currentSchedule.notes;
    } else {
      this.editStartTime = '09:00';
      this.editEndTime = '18:00';
      this.editNotes = '';
    }

    this.isEditing = true;
  }

  // Відкриття модального вікна створення нового об'єкта
  openCreateModal() {
    const defaultCoords = this.plannerService.getNextBuildingCoordinates();
    this.createName = '';
    this.createAddress = '';
    this.createSchedule = '09:00 - 18:00';
    this.createNotes = '';
    this.createX = Math.round(defaultCoords.x);
    this.createY = Math.round(defaultCoords.y);
    this.createValidationError = '';
    this.isCreateModalOpen = true;
  }

  onCreatePreviewClick(event: MouseEvent) {
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const relX = ((event.clientX - rect.left) / rect.width) * 100;
    const relY = ((event.clientY - rect.top) / rect.height) * 100;

    this.createX = Math.round(Math.min(95, Math.max(5, relX)));
    this.createY = Math.round(Math.min(95, Math.max(5, relY)));
  }

  onCreateCoordChange(axis: 'x' | 'y', rawValue: number | string) {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.round(Math.min(95, Math.max(5, parsed)));
    if (axis === 'x') {
      this.createX = clamped;
    } else {
      this.createY = clamped;
    }
  }

  closeCreateModal() {
    this.isCreateModalOpen = false;
    this.createValidationError = '';
  }

  saveNewBuilding() {
    const trimmedName = this.createName.trim();
    if (!trimmedName) {
      this.createValidationError = 'Введіть назву об\'єкта';
      return;
    }
    if (trimmedName.length > 80 || this.createAddress.trim().length > 160 || this.createNotes.trim().length > 500) {
      this.createValidationError = 'Перевірте довжину: назва до 80, адреса до 160, нотатки до 500 символів';
      return;
    }
    const schedule = this.createSchedule.trim().match(/^([01]?\d|2[0-3]):[0-5]\d\s*[-–—]\s*([01]?\d|2[0-3]):[0-5]\d$/);
    const start = schedule ? parseTimeToMinutes(schedule[1].padStart(5, '0')) : null;
    const end = schedule ? parseTimeToMinutes(schedule[2].padStart(5, '0')) : null;
    if (start === null || end === null || end <= start) {
      this.createValidationError = 'Вкажіть коректний графік, де час завершення пізніший за початок';
      return;
    }

    this.searchQuery = '';
    this.plannerService
      .createBuilding(
        trimmedName,
        this.createSchedule,
        this.createNotes,
        this.currentMapIsoDate,
        { x: this.createX, y: this.createY },
        this.createAddress
      )
      .subscribe(() => {
        this.isCreateModalOpen = false;
        this.createValidationError = '';
        void this.nativePlatform.impactMedium();
        this.refreshWorkloadMap();
        this.syncRemindersIfEnabled();
        void this.showToast('Об\'єкт створено');
      });
  }

  // Скасування редагування
  cancelEditing() {
    this.isEditing = false;
  }

  // Вибір дати через календар у режимі редагування
  openEditDatePicker() {
    this.isEditDatePickerOpen = true;
  }

  onEditDateChange(event: CustomEvent) {
    const val = event?.detail?.value;
    if (val) {
      this.editIsoDate = typeof val === 'string' ? val.split('T')[0] : val[0].split('T')[0];
    }
    this.isEditDatePickerOpen = false;
  }

  // Збереження змін об'єкта та синхронізація із Загальним розкладом
  saveBuildingChanges() {
    if (!this.selectedBuilding) return;

    const name = this.editName.trim();
    const address = this.editAddress.trim();
    const notes = this.editNotes.trim();
    const start = parseTimeToMinutes(this.editStartTime);
    const end = parseTimeToMinutes(this.editEndTime);
    if (!name) { void this.showToast('Введіть назву об’єкта'); return; }
    if (name.length > 80 || address.length > 160 || notes.length > 500) {
      void this.showToast('Перевірте довжину: назва до 80, адреса до 160, нотатки до 500 символів');
      return;
    }
    if (start === null || end === null || end <= start) {
      void this.showToast('Час завершення має бути пізнішим за час початку');
      return;
    }

    this.plannerService
      .updateBuilding(
        this.selectedBuilding.id,
        this.editName,
        this.editIsoDate,
        this.editStartTime,
        this.editEndTime,
        this.editNotes,
        this.editAddress
      )
      .subscribe(result => {
        this.selectedBuilding = { ...result.building };
        this.currentCardIsoDate = this.editIsoDate;
        this.currentMapIsoDate = this.editIsoDate;
        this.currentSchedule = { ...result.schedule };
        this.isEditing = false;
        this.refreshWorkloadMap();
        this.syncRemindersIfEnabled();
        void this.showToast(`Зміни для «${result.building.name}» збережено!`);
      });
  }

  zoomIn() {
    if (this.zoomLevel < 1.8) {
      this.zoomLevel = +(this.zoomLevel + 0.15).toFixed(2);
    }
  }

  zoomOut() {
    if (this.zoomLevel > 0.75) {
      this.zoomLevel = +(this.zoomLevel - 0.15).toFixed(2);
    }
  }

  resetMap() {
    this.isProgrammaticPan = true;
    this.zoomLevel = 1.0;
    this.panX = 0;
    this.panY = 0;
    if (this.panTimer) {
      clearTimeout(this.panTimer);
    }
    this.panTimer = setTimeout(() => {
      this.isProgrammaticPan = false;
    }, 550);
  }

  // Підтвердження видалення будинку з карти в режимі конструктора
  async confirmDeleteBuilding(building: Building) {
    const alert = await this.alertCtrl.create({
      header: 'Видалити будинок?',
      message: `Об'єкт «${building.name}» буде видалено з карти.`,
      cssClass: 'dark-alert',
      buttons: [
        { text: 'Скасувати', role: 'cancel' },
        {
          text: 'Видалити',
          role: 'destructive',
          cssClass: 'alert-btn-danger',
          handler: () => {
            const buildingSnapshot: Building = JSON.parse(JSON.stringify(building));
            const relatedEvents = this.plannerService.getCustomEventsForBuildingSnapshot(building.id);
            this.plannerService.deleteBuilding(building.id).subscribe(deleted => {
              if (!deleted) return;
              this.constructorUndoStack.push({
                type: 'delete',
                building: buildingSnapshot,
                events: relatedEvents
              });
              if (this.selectedBuilding?.id === building.id) {
                this.closeBottomSheet();
              }
              this.refreshWorkloadMap();
              this.syncRemindersIfEnabled();
              void this.showToast('Об\'єкт видалено');
            });
          }
        }
      ]
    });
    await alert.present();
  }

  async showToast(message: string) {
    const toast = await this.toastCtrl.create({
      message,
      duration: 2500,
      position: 'top',
      cssClass: 'custom-toast'
    });
    await toast.present();
  }

  async showFeatureToast(featureName: string = 'Функція') {
    await this.showToast(`${featureName} знаходиться в розробці`);
  }
}
