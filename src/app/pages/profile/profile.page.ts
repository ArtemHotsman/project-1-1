import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { ToastController } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { UserProfile, computeUserInitials } from '../../models/planner.models';
import { MockPlannerService } from '../../services/mock-planner.service';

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
  private toastCtrl = inject(ToastController);
  private profileSub?: Subscription;

  userProfile: UserProfile = {
    initials: 'АГ',
    name: 'Артем Гоцман',
    email: 'kn253_gai@student.ztu.edu.ua',
    avatarUrl: null
  };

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

  ngOnInit() {
    this.profileSub = this.plannerService.getUserProfile().subscribe(profile => {
      this.userProfile = profile;
    });
  }

  ngOnDestroy() {
    this.profileSub?.unsubscribe();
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

  triggerAvatarUpload(target: 'card' | 'modal') {
    this.avatarUploadTarget = target;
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

    try {
      const compressedDataUrl = await this.compressImageToDataUrl(file, 256, 0.8);
      if (this.avatarUploadTarget === 'modal') {
        this.editAvatarUrl = compressedDataUrl;
      } else {
        this.plannerService.updateUserAvatar(compressedDataUrl).subscribe(async () => {
          await this.presentToast('Фото профілю оновлено');
        });
      }
    } catch {
      await this.presentToast('Не вдалося обробити зображення');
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
      await this.presentToast('Профіль оновлено');
    });
  }

  private compressImageToDataUrl(file: File, maxSize: number, quality: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();

      img.onload = () => {
        try {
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
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Image load failed'));
      };

      img.src = objectUrl;
    });
  }

  async onSettingClick(item: SettingItem) {
    await this.showFeatureToast(item.title);
  }

  async onLogoutClick() {
    await this.showFeatureToast('Вихід з акаунта');
  }

  async showFeatureToast(featureName: string = 'Функція') {
    await this.presentToast(`${featureName} знаходиться в розробці`);
  }

  private async presentToast(message: string) {
    const toast = await this.toastCtrl.create({
      message,
      duration: 2000,
      position: 'top',
      cssClass: 'custom-toast'
    });
    await toast.present();
  }
}
