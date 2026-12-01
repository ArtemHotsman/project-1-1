import { Component, inject } from '@angular/core';
import { NativePlatformService } from '../../services/native-platform.service';

@Component({
  selector: 'app-tabs',
  templateUrl: './tabs.page.html',
  styleUrls: ['./tabs.page.scss'],
  standalone: false
})
export class TabsPage {
  private nativePlatform = inject(NativePlatformService);

  onTabChanged() {
    void this.nativePlatform.selectionChanged();
  }
}
