import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Subscription } from 'rxjs';
import { AppThemeMode } from './models/planner.models';
import { MockPlannerService } from './services/mock-planner.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent implements OnInit, OnDestroy {
  private plannerService = inject(MockPlannerService);
  private settingsSub?: Subscription;

  ngOnInit() {
    this.settingsSub = this.plannerService.getAppSettings().subscribe(settings => {
      this.applyTheme(settings.theme);
    });
  }

  ngOnDestroy() {
    this.settingsSub?.unsubscribe();
  }

  private applyTheme(theme: AppThemeMode) {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.remove('ion-palette-dark');
      root.classList.add('theme-light');
    } else {
      root.classList.add('ion-palette-dark');
      root.classList.remove('theme-light');
    }

    if (Capacitor.isNativePlatform()) {
      void StatusBar.setStyle({
        style: theme === 'light' ? Style.Light : Style.Dark
      }).catch(() => {
        // Ігноруємо на непідтримуваних платформах
      });
    }
  }
}
