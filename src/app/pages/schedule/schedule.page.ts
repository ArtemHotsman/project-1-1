import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ActionSheetController, ToastController, ViewWillEnter } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { ScheduleEvent, shiftIsoDate, toDisplayDate } from '../../models/planner.models';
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
  private toastCtrl = inject(ToastController);
  private eventsSub?: Subscription;

  // Поточна дата у форматі ISO (YYYY-MM-DD), за замовчуванням 2026-11-01 (як на макеті Figma)
  currentIsoDate = '2026-11-01';
  events: ScheduleEvent[] = [];
  sortAsc = true;
  selectedBuildingFilter = 'all';
  isDatePickerOpen = false;

  // Експорт утиліти для використання в шаблоні
  toDisplay = toDisplayDate;

  ngOnInit() {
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
    this.loadEvents();
  }

  loadEvents() {
    this.plannerService
      .getEvents(this.currentIsoDate, this.selectedBuildingFilter, this.sortAsc)
      .subscribe(data => {
        this.events = data;
      });
  }

  // Перехід із рядка події на карту з центруванням і підсвіткою будинку
  openEventOnMap(item: ScheduleEvent) {
    void this.nativePlatform.impactLight();
    this.plannerService.requestMapFocus(item.buildingId, item.buildingName, item.date);
    void this.router.navigate(['/tabs/home']);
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
    this.plannerService.getBuildings().subscribe(async buildings => {
      const buildingButtons = buildings.map(b => ({
        text: b.name,
        handler: () => {
          this.selectedBuildingFilter = b.name;
          this.loadEvents();
        }
      }));

      // Також додаємо Буд 4 і Буд 5, якщо вони є у статичних записах
      ['Буд 4', 'Буд 5'].forEach(name => {
        if (!buildings.some(b => b.name === name)) {
          buildingButtons.push({
            text: name,
            handler: () => {
              this.selectedBuildingFilter = name;
              this.loadEvents();
            }
          });
        }
      });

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
    const toast = await this.toastCtrl.create({
      message: `${featureName} знаходиться в розробці`,
      duration: 2000,
      position: 'top',
      cssClass: 'custom-toast'
    });
    await toast.present();
  }
}
