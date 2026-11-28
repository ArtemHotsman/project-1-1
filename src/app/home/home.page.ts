import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';
import { Building, BuildingDateSchedule, shiftIsoDate, toDisplayDate } from '../models/planner.models';
import { MockPlannerService } from '../services/mock-planner.service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: false,
})
export class HomePage implements OnInit {

  private plannerService = inject(MockPlannerService);
  private toastCtrl = inject(ToastController);
  private alertCtrl = inject(AlertController);

  @ViewChild('mapViewport') mapViewportRef?: ElementRef<HTMLDivElement>;

  buildings: Building[] = [];
  filteredBuildings: Building[] = [];
  selectedBuilding: Building | null = null;
  isBottomSheetOpen = false;
  searchQuery = '';

  // Стан режиму конструктора (перетягування будинків на карті)
  isConstructorMode = false;
  draggingBuildingId: string | null = null;
  private draggingBuildingPointerId: number | null = null;
  private dragBuildingStartX = 0;
  private dragBuildingStartY = 0;
  private dragBuildingInitialX = 0;
  private dragBuildingInitialY = 0;
  private draggedBuildingRef: Building | null = null;

  // Стан дати та розкладу для картки об'єкта
  currentCardIsoDate = '2026-10-03';
  currentSchedule: BuildingDateSchedule | null = null;
  isCardDatePickerOpen = false;
  isEditDatePickerOpen = false;

  // Стан режиму редагування об'єкта
  isEditing = false;
  editName = '';
  editIsoDate = '2026-10-03';
  editStartTime = '09:00';
  editEndTime = '18:00';
  editNotes = '';

  // Стан режиму створення нового об'єкта
  isCreateModalOpen = false;
  createName = '';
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

  // Експорт утиліти для використання у шаблоні
  toDisplay = toDisplayDate;

  ngOnInit() {
    this.loadBuildings();
  }

  loadBuildings() {
    this.plannerService.getBuildings().subscribe(data => {
      this.buildings = data;
      this.applySearchFilter();
      // Оновлюємо вибраний об'єкт, якщо він уже відкритий
      if (this.selectedBuilding) {
        const updated = data.find(b => b.id === this.selectedBuilding?.id);
        if (updated) {
          this.selectedBuilding = { ...updated };
          this.loadScheduleForCurrentCardDate();
        }
      }
    });
  }

  onSearch(event: any) {
    this.searchQuery = (event?.target?.value || '').trim().toLowerCase();
    this.applySearchFilter();
  }

  private applySearchFilter() {
    if (!this.searchQuery) {
      this.filteredBuildings = [...this.buildings];
      return;
    }

    this.filteredBuildings = this.buildings.filter(b =>
      b.name.toLowerCase().includes(this.searchQuery) ||
      (b.address || '').toLowerCase().includes(this.searchQuery)
    );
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
    if (this.isConstructorMode && this.isBottomSheetOpen) {
      this.closeBottomSheet();
    }
    if (!this.isConstructorMode) {
      this.draggingBuildingId = null;
      this.draggingBuildingPointerId = null;
      this.draggedBuildingRef = null;
    }
  }

  // Перетягування конкретного будинку в режимі конструктора
  onBuildingPointerDown(event: PointerEvent, building: Building) {
    if (!this.isConstructorMode || event.button !== 0) return;

    event.stopPropagation();
    event.preventDefault();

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

    this.draggedBuildingRef.x = this.clampPercent(this.dragBuildingInitialX + deltaXPercent);
    this.draggedBuildingRef.y = this.clampPercent(this.dragBuildingInitialY + deltaYPercent);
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
    const finalX = this.draggedBuildingRef.x;
    const finalY = this.draggedBuildingRef.y;

    this.draggingBuildingId = null;
    this.draggingBuildingPointerId = null;
    this.draggedBuildingRef = null;

    this.plannerService.updateBuildingCoordinates(updatedId, finalX, finalY).subscribe();
  }

  private clampPercent(val: number): number {
    return Math.round(Math.min(95, Math.max(5, val)) * 10) / 10;
  }

  // Вибір будинку та відкриття/перемикання Bottom Sheet
  selectBuilding(building: Building) {
    if (this.isConstructorMode || this.hasPanned) return;
    this.selectedBuilding = { ...building };
    this.isEditing = false;

    // Встановлюємо дату: якщо у будинку є розклад на 2026-10-03, беремо її, інакше першу доступну
    const dates = Object.keys(building.schedules || {});
    if (dates.length > 0 && !dates.includes(this.currentCardIsoDate)) {
      this.currentCardIsoDate = dates[0];
    } else if (dates.length === 0) {
      this.currentCardIsoDate = '2026-10-03';
    }

    this.loadScheduleForCurrentCardDate();
    this.isBottomSheetOpen = true;
  }

  // Завантаження розкладу вибраного будинку для поточної дати
  loadScheduleForCurrentCardDate() {
    if (!this.selectedBuilding) return;
    this.plannerService
      .getBuildingSchedule(this.selectedBuilding.id, this.currentCardIsoDate)
      .subscribe(schedule => {
        this.currentSchedule = schedule;
      });
  }

  // Гортання дати на картці вліво (-1 день)
  prevCardDay() {
    this.currentCardIsoDate = shiftIsoDate(this.currentCardIsoDate, -1);
    this.loadScheduleForCurrentCardDate();
  }

  // Гортання дати на картці вправо (+1 день)
  nextCardDay() {
    this.currentCardIsoDate = shiftIsoDate(this.currentCardIsoDate, 1);
    this.loadScheduleForCurrentCardDate();
  }

  // Вибір дати через ion-datetime у режимі перегляду
  openCardDatePicker() {
    this.isCardDatePickerOpen = true;
  }

  onCardDateChange(event: any) {
    const val = event?.detail?.value;
    if (val) {
      this.currentCardIsoDate = typeof val === 'string' ? val.split('T')[0] : val[0].split('T')[0];
      this.loadScheduleForCurrentCardDate();
    }
    this.isCardDatePickerOpen = false;
  }

  // Закриття Bottom Sheet
  closeBottomSheet() {
    this.isBottomSheetOpen = false;
    this.isEditing = false;
    this.isCardDatePickerOpen = false;
    this.isEditDatePickerOpen = false;
    setTimeout(() => {
      if (!this.isBottomSheetOpen) {
        this.selectedBuilding = null;
      }
    }, 360);
  }

  // Перехід у режим редагування
  startEditing() {
    if (!this.selectedBuilding) return;
    this.editName = this.selectedBuilding.name;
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

    this.searchQuery = '';
    this.plannerService
      .createBuilding(
        trimmedName,
        this.createSchedule,
        this.createNotes,
        this.currentCardIsoDate,
        { x: this.createX, y: this.createY }
      )
      .subscribe(() => {
        this.isCreateModalOpen = false;
        this.createValidationError = '';
        this.showToast('Об\'єкт створено');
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

  onEditDateChange(event: any) {
    const val = event?.detail?.value;
    if (val) {
      this.editIsoDate = typeof val === 'string' ? val.split('T')[0] : val[0].split('T')[0];
    }
    this.isEditDatePickerOpen = false;
  }

  // Збереження змін об'єкта та синхронізація із Загальним розкладом
  saveBuildingChanges() {
    if (!this.selectedBuilding) return;

    this.plannerService
      .updateBuilding(
        this.selectedBuilding.id,
        this.editName,
        this.editIsoDate,
        this.editStartTime,
        this.editEndTime,
        this.editNotes
      )
      .subscribe(result => {
        this.selectedBuilding = { ...result.building };
        this.currentCardIsoDate = this.editIsoDate;
        this.currentSchedule = { ...result.schedule };
        this.isEditing = false;
        this.showToast(`Зміни для «${result.building.name}» збережено!`);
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
    this.zoomLevel = 1.0;
    this.panX = 0;
    this.panY = 0;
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
            this.plannerService.deleteBuilding(building.id).subscribe(() => {
              if (this.selectedBuilding?.id === building.id) {
                this.closeBottomSheet();
              }
              this.showToast('Об\'єкт видалено');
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
