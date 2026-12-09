import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ActionSheetController, AlertController, ToastController, ViewWillEnter } from '@ionic/angular';
import { Subscription, take } from 'rxjs';
import {
  ScheduleEvent,
  getTodayIsoDate,
  parseTimeToMinutes,
  shiftIsoDate,
  toDisplayDate
} from '../../models/planner.models';
import { MockPlannerService } from '../../services/mock-planner.service';
import { NativePlatformService } from '../../services/native-platform.service';

@Component({
  selector: 'app-schedule',
  templateUrl: './schedule.page.html',
  styleUrls: ['./schedule.page.scss'],
  standalone: false
})
export class SchedulePage implements OnInit, OnDestroy, ViewWillEnter {

  private plannerService = inject(MockPlannerService);
  private nativePlatform = inject(NativePlatformService);
  private router = inject(Router);
  private actionSheetCtrl = inject(ActionSheetController);
  private alertCtrl = inject(AlertController);
  private toastCtrl = inject(ToastController);
  private eventsSub?: Subscription;

  // Поточна дата у форматі ISO (YYYY-MM-DD)
  currentIsoDate = getTodayIsoDate();
  todayIsoDate = getTodayIsoDate();
  events: ScheduleEvent[] = [];
  sortAsc = true;
  selectedBuildingFilter = 'all';
  isDatePickerOpen = false;
  calendarHighlightedDates: Array<{ date: string; textColor: string; backgroundColor: string }> = [];

  // Стан модального вікна редагування події/графіка
  isEditEventModalOpen = false;
  editingEvent: ScheduleEvent | null = null;
  editEventStartTime = '09:00';
  editEventEndTime = '10:00';
  editEventDescription = '';
  editEventValidationError = '';
  editEventConflict: ScheduleEvent | null = null;

  // Експорт утиліти для використання в шаблоні
  toDisplay = toDisplayDate;

  ngOnInit() {
    this.currentIsoDate = getTodayIsoDate();
    this.todayIsoDate = this.currentIsoDate;
    this.loadEvents();
    this.eventsSub = this.plannerService.getEventsChanged().subscribe(() => {
      this.loadEvents();
    });
  }

  ngOnDestroy() {
    this.eventsSub?.unsubscribe();
  }

  // Щоразу при переході на вкладку розкладу автоматично освіжаємо список подій
  ionViewWillEnter() {
    this.todayIsoDate = getTodayIsoDate();
    this.loadEvents();
  }

  loadEvents() {
    this.plannerService
      .getEvents(this.currentIsoDate, this.selectedBuildingFilter, this.sortAsc)
      .subscribe(data => {
        this.events = data;
      });
    this.refreshHighlightedDates();
  }

  private refreshHighlightedDates() {
    const dates = this.plannerService.getDatesWithEvents(this.selectedBuildingFilter);
    this.calendarHighlightedDates = dates.map(date => ({
      date,
      textColor: 'var(--app-primary-text, #F4F4F5)',
      backgroundColor: 'rgba(99, 102, 241, 0.24)'
    }));
  }

  selectToday() {
    this.todayIsoDate = getTodayIsoDate();
    this.currentIsoDate = this.todayIsoDate;
    void this.nativePlatform.impactLight();
    this.loadEvents();
  }

  // Перехід із рядка події на карту з центруванням і підсвіткою будинку
  openEventOnMap(item: ScheduleEvent) {
    void this.nativePlatform.impactLight();
    this.plannerService.requestMapFocus(item.buildingId, item.buildingName, item.date);
    void this.router.navigate(['/tabs/home']);
  }

  // Редагування події або графіка роботи зі списку розкладу
  openEditEventModal(item: ScheduleEvent, event: Event) {
    event.stopPropagation();
    this.editingEvent = { ...item };
    this.editEventStartTime = item.startTime || item.time || '09:00';
    this.editEventEndTime = item.endTime || '10:00';
    this.editEventDescription = item.description === '...' ? '' : (item.description || '');
    this.editEventValidationError = '';
    this.editEventConflict = null;
    this.isEditEventModalOpen = true;
    void this.nativePlatform.impactLight();
  }

  closeEditEventModal() {
    this.isEditEventModalOpen = false;
    this.editingEvent = null;
    this.editEventValidationError = '';
    this.editEventConflict = null;
  }

  onEditEventFieldChange() {
    this.editEventValidationError = '';
    this.editEventConflict = null;
  }

  resolveEditEventConflict() {
    this.editEventConflict = null;
  }

  saveEditedEvent(forceSave: boolean = false) {
    if (!this.editingEvent) return;

    const cleanDescription = this.editEventDescription.trim();
    if (!cleanDescription) {
      this.editEventValidationError = 'Введіть опис або нотатку';
      return;
    }
    if (cleanDescription.length > 120) {
      this.editEventValidationError = 'Опис події має містити не більше 120 символів';
      return;
    }

    const startMin = parseTimeToMinutes(this.editEventStartTime);
    const endMin = parseTimeToMinutes(this.editEventEndTime);
    if (startMin === null || endMin === null || endMin <= startMin) {
      this.editEventValidationError = 'Час завершення має бути пізнішим за час початку';
      return;
    }

    if (!forceSave) {
      const conflict = this.plannerService.findConflictingEvent(
        this.editingEvent.date,
        this.editEventStartTime,
        this.editEventEndTime,
        this.editingEvent.buildingId,
        this.editingEvent.id
      );

      if (conflict) {
        this.editEventConflict = conflict;
        void this.nativePlatform.impactLight();
        return;
      }
    }

    const target = this.editingEvent;
    if (target.source === 'schedule' && target.buildingId) {
      this.plannerService.getBuildingById(target.buildingId).pipe(take(1)).subscribe(building => {
        if (!building) return;
        this.plannerService
          .updateBuilding(
            building.id,
            building.name,
            target.date,
            this.editEventStartTime,
            this.editEventEndTime,
            cleanDescription
          )
          .subscribe(() => {
            this.closeEditEventModal();
            this.loadEvents();
            void this.nativePlatform.impactMedium();
            this.syncRemindersIfEnabled();
            void this.presentToast('Графік оновлено');
          });
      });
      return;
    }

    this.plannerService
      .updateBuildingEvent(
        target.id,
        this.editEventStartTime,
        this.editEventEndTime,
        cleanDescription
      )
      .subscribe(updated => {
        if (!updated) return;
        this.closeEditEventModal();
        this.loadEvents();
        void this.nativePlatform.impactMedium();
        this.syncRemindersIfEnabled();
        void this.presentToast('Подію оновлено');
      });
  }

  goToNearestEventDate() {
    const dates = this.plannerService.getDatesWithEvents(this.selectedBuildingFilter);
    if (!dates.length) {
      this.selectedBuildingFilter = 'all';
      this.loadEvents();
      return;
    }
    const today = getTodayIsoDate();
    const todayTime = new Date(`${today}T00:00:00`).getTime();
    const nearest = dates.sort((a, b) =>
      Math.abs(new Date(`${a}T00:00:00`).getTime() - todayTime) -
      Math.abs(new Date(`${b}T00:00:00`).getTime() - todayTime)
    )[0];
    this.currentIsoDate = nearest;
    this.loadEvents();
  }

  clearScheduleFilters() {
    this.selectedBuildingFilter = 'all';
    this.currentIsoDate = getTodayIsoDate();
    this.todayIsoDate = this.currentIsoDate;
    this.loadEvents();
  }

  async confirmDeleteEvent(item: ScheduleEvent, event: Event) {
    event.stopPropagation();
    const isScheduleEntry = item.source === 'schedule';

    const alert = await this.alertCtrl.create({
      header: isScheduleEntry ? 'Видалити графік на дату?' : 'Видалити подію?',
      message: isScheduleEntry
        ? `Запис графіка роботи для «${item.buildingName}» на ${toDisplayDate(item.date)} буде видалено.`
        : `Подію «${item.description}» (${item.startTime || item.time}) буде видалено з розкладу.`,
      cssClass: 'dark-alert',
      buttons: [
        { text: 'Скасувати', role: 'cancel' },
        {
          text: 'Видалити',
          role: 'destructive',
          cssClass: 'alert-btn-danger',
          handler: () => {
            const delete$ = isScheduleEntry && item.buildingId
              ? this.plannerService.deleteBuildingSchedule(item.buildingId, item.date)
              : this.plannerService.deleteBuildingEvent(item.id);

            delete$.subscribe(deleted => {
              if (!deleted) return;
              this.loadEvents();
              void this.nativePlatform.impactMedium();
              this.syncRemindersIfEnabled();
              void this.presentToast(isScheduleEntry ? 'Графік на дату видалено' : 'Подію видалено');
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

  // Необмежене перемикання дат: перехід на попередній день (-1 день)
  prevDay() {
    this.currentIsoDate = shiftIsoDate(this.currentIsoDate, -1);
    this.loadEvents();
  }

  // Необмежене перемикання дат: перехід на наступний день (+1 день)
  nextDay() {
    this.currentIsoDate = shiftIsoDate(this.currentIsoDate, 1);
    this.loadEvents();
  }

  // Відкриття календаря ion-datetime
  openDatePicker() {
    this.isDatePickerOpen = true;
  }

  onDateChange(event: CustomEvent) {
    const val = event?.detail?.value;
    if (val) {
      this.currentIsoDate = typeof val === 'string' ? val.split('T')[0] : val[0].split('T')[0];
      this.loadEvents();
    }
    this.isDatePickerOpen = false;
  }

  toggleSort() {
    this.sortAsc = !this.sortAsc;
    this.loadEvents();
  }

  async openBuildingPicker() {
    this.plannerService.getBuildings().pipe(take(1)).subscribe(async buildings => {
      const buildingButtons = buildings.map(b => ({
        text: b.name,
        handler: () => {
          this.selectedBuildingFilter = b.name;
          this.loadEvents();
        }
      }));

      const actionSheet = await this.actionSheetCtrl.create({
        header: 'Вибір будинку для розкладу',
        buttons: [
          {
            text: 'Всі будинки',
            role: this.selectedBuildingFilter === 'all' ? 'selected' : '',
            handler: () => {
              this.selectedBuildingFilter = 'all';
              this.loadEvents();
            }
          },
          ...buildingButtons,
          {
            text: 'Скасувати',
            role: 'cancel'
          }
        ]
      });
      await actionSheet.present();
    });
  }

  async showFeatureToast(featureName: string = 'Функція') {
    await this.presentToast(`${featureName} знаходиться в розробці`);
  }

  private async presentToast(message: string) {
    const toast = await this.toastCtrl.create({
      message,
      duration: 2200,
      position: 'top',
      cssClass: 'custom-toast'
    });
    await toast.present();
  }
}
