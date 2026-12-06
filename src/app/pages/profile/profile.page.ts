import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { AppThemeMode, UserProfile, computeUserInitials } from '../../models/planner.models';
import { MockPlannerService } from '../../services/mock-planner.service';
import {
  NativePlatformService,
  PermissionStatusValue,
  PlatformPermissionsStatus
} from '../../services/native-platform.service';

interface SettingItem {
  id: string;
  title: string;
  icon: string;
}

@Component({
  selector: 'app-profile',
  templateUrl: './profile.page.html',
  styleUrls: ['./profile.page.scss'],
  standalone: false
})
export class ProfilePage implements OnInit, OnDestroy {

  @ViewChild('avatarInput') avatarInputRef?: ElementRef<HTMLInputElement>;

  private plannerService = inject(MockPlannerService);
  private nativePlatform = inject(NativePlatformService);
  private alertCtrl = inject(AlertController);
  private toastCtrl = inject(ToastController);
  private subscriptions = new Subscription();

  userProfile: UserProfile = {
    initials: 'АГ',
    name: 'Артем Гоцман',
    email: 'kn253_gai@student.ztu.edu.ua',
    avatarUrl: null
  };

  currentTheme: AppThemeMode = 'dark';
  notificationsEnabled = false;
  isSignedIn = true;

  // Стан локального входу після виходу з акаунта
  loginName = '';
  loginEmail = '';
  loginValidationError = '';

  // Стан модальних вікон «Конфіденційність та дані» і «Допомога та підтримка»
  isPrivacyModalOpen = false;
  isHelpModalOpen = false;
  isLoadingPermissions = false;
  permissionsStatus: PlatformPermissionsStatus = {
    camera: 'prompt',
    notifications: 'prompt'
  };
  dataStats = { buildingsCount: 0, customEventsCount: 0 };

  isEditModalOpen = false;
  editName = '';
  editEmail = '';
  editAvatarUrl: string | null = null;
  validationError = '';
  private avatarUploadTarget: 'card' | 'modal' = 'card';

  settingsList: SettingItem[] = [
    { id: 'general', title: 'Загальні налаштування', icon: 'settings-outline' },
    { id: 'notifications', title: 'Сповіщення', icon: 'notifications-outline' },
    { id: 'privacy', title: 'Конфіденційність', icon: 'shield-checkmark-outline' },
    { id: 'help', title: 'Допомога та підтримка', icon: 'help-circle-outline' }
  ];

  get previewInitials(): string {
    return computeUserInitials(this.editName);
  }

  get isLightTheme(): boolean {
    return this.currentTheme === 'light';
  }

  ngOnInit() {
    this.subscriptions.add(
      this.plannerService.getUserProfile().subscribe(profile => {
        this.userProfile = profile;
      })
    );

    this.subscriptions.add(
      this.plannerService.getAppSettings().subscribe(settings => {
        this.currentTheme = settings.theme;
        this.notificationsEnabled = settings.notificationsEnabled;
      })
    );

    this.subscriptions.add(
      this.plannerService.getAuthSignedIn().subscribe(signedIn => {
        this.isSignedIn = signedIn;
      })
    );
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }

  openEditProfile() {
    this.editName = this.userProfile.name;
    this.editEmail = this.userProfile.email;
    this.editAvatarUrl = this.userProfile.avatarUrl ?? null;
    this.validationError = '';
    this.isEditModalOpen = true;
  }

  cancelEditProfile() {
    this.isEditModalOpen = false;
    this.validationError = '';
  }

  async triggerAvatarUpload(target: 'card' | 'modal') {
    this.avatarUploadTarget = target;

    const nativeResult = await this.nativePlatform.pickAvatarFromNativeCamera();
    if (nativeResult.status === 'selected') {
      try {
        const compressedDataUrl = await this.compressImageSourceToDataUrl(nativeResult.dataUrl, 256, 0.8);
        this.applyAvatarDataUrl(compressedDataUrl);
      } catch {
        await this.presentToast('Не вдалося обробити зображення');
      }
      return;
    }

    if (nativeResult.status === 'cancelled') {
      return;
    }

    // Fallback для веб-браузера через прихований <input type="file">
    this.avatarInputRef?.nativeElement?.click();
  }

  async onAvatarFileSelected(event: Event) {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (input) {
      input.value = '';
    }
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      await this.presentToast('Оберіть файл зображення');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const compressedDataUrl = await this.compressImageSourceToDataUrl(objectUrl, 256, 0.8);
      this.applyAvatarDataUrl(compressedDataUrl);
    } catch {
      await this.presentToast('Не вдалося обробити зображення');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  private applyAvatarDataUrl(compressedDataUrl: string) {
    void this.nativePlatform.impactLight();
    if (this.avatarUploadTarget === 'modal') {
      this.editAvatarUrl = compressedDataUrl;
    } else {
      this.plannerService.updateUserAvatar(compressedDataUrl).subscribe(async () => {
        await this.presentToast('Фото профілю оновлено');
      });
    }
  }

  removeAvatar(target: 'card' | 'modal') {
    if (target === 'modal') {
      this.editAvatarUrl = null;
      return;
    }

    this.plannerService.updateUserAvatar(null).subscribe(async () => {
      await this.presentToast('Фото профілю видалено');
    });
  }

  saveProfileChanges() {
    const cleanName = this.editName.trim();
    const cleanEmail = this.editEmail.trim();

    if (!cleanName) {
      this.validationError = 'Введіть ім’я та прізвище';
      return;
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      this.validationError = 'Введіть коректний email';
      return;
    }

    this.plannerService.updateUserProfile(cleanName, cleanEmail, this.editAvatarUrl).subscribe(async () => {
      this.isEditModalOpen = false;
      this.validationError = '';
      void this.nativePlatform.impactMedium();
      await this.presentToast('Профіль оновлено');
    });
  }

  private compressImageSourceToDataUrl(src: string, maxSize: number, quality: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new Image();

      img.onload = () => {
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        const targetSize = Math.min(maxSize, minSide);

        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }

        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };

      img.onerror = () => {
        reject(new Error('Image load failed'));
      };

      img.src = src;
    });
  }

  onThemeToggleChange(checked: boolean) {
    const nextTheme: AppThemeMode = checked ? 'light' : 'dark';
    if (nextTheme === this.currentTheme) return;
    this.plannerService.updateTheme(nextTheme);
    void this.nativePlatform.impactLight();
    void this.presentToast(nextTheme === 'light' ? 'Увімкнено світлу тему' : 'Увімкнено темну тему');
  }

  async onNotificationsToggleChange(checked: boolean) {
    if (checked === this.notificationsEnabled) return;
    this.plannerService.updateNotificationsEnabled(checked);
    void this.nativePlatform.impactLight();

    const allEvents = this.plannerService.getAllEventsSnapshot();
    const syncResult = await this.nativePlatform.syncEventReminders(allEvents, checked);

    if (!checked) {
      await this.presentToast('Нагадування вимкнено');
      return;
    }

    if (syncResult.mode === 'denied') {
      await this.presentToast('Надайте дозвіл на сповіщення у налаштуваннях пристрою');
      return;
    }

    if (syncResult.mode === 'native') {
      await this.presentToast(`Сповіщення увімкнено (заплановано: ${syncResult.scheduledCount})`);
      return;
    }

    await this.presentToast(`Нагадування за 15 хв увімкнено (веб-режим: ${syncResult.scheduledCount} подій)`);
  }

  async onSettingClick(item: SettingItem) {
    if (item.id === 'general') {
      this.onThemeToggleChange(this.currentTheme === 'dark');
      return;
    }
    if (item.id === 'notifications') {
      await this.onNotificationsToggleChange(!this.notificationsEnabled);
      return;
    }
    if (item.id === 'privacy') {
      await this.openPrivacyModal();
      return;
    }
    if (item.id === 'help') {
      this.openHelpModal();
      return;
    }
    await this.showFeatureToast(item.title);
  }

  async openPrivacyModal() {
    this.dataStats = this.plannerService.getDataStatsSnapshot();
    this.isPrivacyModalOpen = true;
    await this.refreshPermissionsStatus();
  }

  closePrivacyModal() {
    this.isPrivacyModalOpen = false;
  }

  async refreshPermissionsStatus() {
    this.isLoadingPermissions = true;
    try {
      this.permissionsStatus = await this.nativePlatform.getPermissionsStatus();
    } finally {
      this.isLoadingPermissions = false;
    }
  }

  async requestNotificationsAccess() {
    const result = await this.nativePlatform.requestNotificationPermission();
    await this.refreshPermissionsStatus();
    if (result === 'granted') {
      await this.presentToast('Дозвіл на сповіщення надано');
    } else if (result === 'denied') {
      await this.presentToast('Доступ до сповіщень заблоковано в браузері/системі');
    } else {
      await this.presentToast('Сповіщення недоступні в поточному середовищі');
    }
  }

  permissionLabel(status: PermissionStatusValue): string {
    switch (status) {
      case 'granted':
        return 'Дозволено';
      case 'denied':
        return 'Заборонено';
      case 'prompt':
        return 'За запитом';
      default:
        return 'Недоступно';
    }
  }

  async confirmResetDefaultData() {
    const alert = await this.alertCtrl.create({
      header: 'Скинути дані до початкових?',
      message: 'Усі створені вами об’єкти та події буде замінено початковим тестовим набором (Буд 1–Буд 5).',
      cssClass: 'dark-alert',
      buttons: [
        { text: 'Скасувати', role: 'cancel' },
        {
          text: 'Скинути',
          role: 'destructive',
          cssClass: 'alert-btn-danger',
          handler: () => {
            this.plannerService.resetToDefaultData().subscribe(async () => {
              this.dataStats = this.plannerService.getDataStatsSnapshot();
              if (this.notificationsEnabled) {
                await this.nativePlatform.syncEventReminders(
                  this.plannerService.getAllEventsSnapshot(),
                  true
                );
              }
              void this.nativePlatform.impactMedium();
              await this.presentToast('Дані скинуто до початкових');
            });
          }
        }
      ]
    });
    await alert.present();
  }

  openHelpModal() {
    this.isHelpModalOpen = true;
  }

  closeHelpModal() {
    this.isHelpModalOpen = false;
  }

  async onLogoutClick() {
    const alert = await this.alertCtrl.create({
      header: 'Вийти з акаунта?',
      message: 'Поточну локальну сесію буде завершено. Збережені об’єкти та розклад залишаться на пристрої.',
      cssClass: 'dark-alert',
      buttons: [
        { text: 'Скасувати', role: 'cancel' },
        {
          text: 'Вийти',
          role: 'destructive',
          cssClass: 'alert-btn-danger',
          handler: () => {
            this.plannerService.signOutLocal().subscribe(async () => {
              this.loginName = '';
              this.loginEmail = '';
              this.loginValidationError = '';
              void this.nativePlatform.impactLight();
              await this.presentToast('Ви вийшли з локального профілю');
            });
          }
        }
      ]
    });
    await alert.present();
  }

  signInWithForm() {
    const cleanName = this.loginName.trim();
    const cleanEmail = this.loginEmail.trim();

    if (!cleanName) {
      this.loginValidationError = 'Введіть ім’я та прізвище';
      return;
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      this.loginValidationError = 'Введіть коректний email';
      return;
    }

    this.plannerService.signInLocal(cleanName, cleanEmail).subscribe(async () => {
      this.loginValidationError = '';
      void this.nativePlatform.impactMedium();
      await this.presentToast('Вхід у локальний профіль виконано');
    });
  }

  signInDemoProfile() {
    this.plannerService.signInWithDefaultProfile().subscribe(async () => {
      this.loginValidationError = '';
      void this.nativePlatform.impactMedium();
      await this.presentToast('Увійшли під демо-профілем');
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
