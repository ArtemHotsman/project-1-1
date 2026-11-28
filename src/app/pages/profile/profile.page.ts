import { Component, OnDestroy, OnInit, inject } from '@angular/core';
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

  private plannerService = inject(MockPlannerService);
  private toastCtrl = inject(ToastController);
  private profileSub?: Subscription;

  userProfile: UserProfile = {
    initials: 'АГ',
    name: 'Артем Гоцман',
    email: 'kn253_gai@student.ztu.edu.ua'
  };

  isEditModalOpen = false;
  editName = '';
  editEmail = '';
  validationError = '';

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
    this.validationError = '';
    this.isEditModalOpen = true;
  }

  cancelEditProfile() {
    this.isEditModalOpen = false;
    this.validationError = '';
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

    this.plannerService.updateUserProfile(cleanName, cleanEmail).subscribe(async () => {
      this.isEditModalOpen = false;
      this.validationError = '';
      await this.presentToast('Профіль оновлено');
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
