import { Component, OnInit, inject } from '@angular/core';
import { ToastController } from '@ionic/angular';
import { UserProfile } from '../../models/planner.models';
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
export class ProfilePage implements OnInit {

  private plannerService = inject(MockPlannerService);
  private toastCtrl = inject(ToastController);

  userProfile: UserProfile = {
    initials: 'АГ',
    name: 'Артем Гоцман',
    email: 'kn253_gai@student.ztu.edu.ua'
  };

  settingsList: SettingItem[] = [
    { id: 'general', title: 'Загальні налаштування', icon: 'settings-outline' },
    { id: 'notifications', title: 'Сповіщення', icon: 'notifications-outline' },
    { id: 'privacy', title: 'Конфіденційність', icon: 'shield-checkmark-outline' },
    { id: 'help', title: 'Допомога та підтримка', icon: 'help-circle-outline' }
  ];

  ngOnInit() {
    this.plannerService.getUserProfile().subscribe(profile => {
      this.userProfile = profile;
    });
  }

  async onSettingClick(item: SettingItem) {
    await this.showFeatureToast(item.title);
  }

  async onLogoutClick() {
    await this.showFeatureToast('Вихід з акаунта');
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
