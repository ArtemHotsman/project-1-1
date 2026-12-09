import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications, LocalNotificationSchema } from '@capacitor/local-notifications';
import { ScheduleEvent, parseTimeToMinutes } from '../models/planner.models';

export interface NotificationSyncResult {
  scheduledCount: number;
  mode: 'native' | 'web' | 'disabled' | 'denied';
  permissionGranted: boolean;
}

export type PermissionStatusValue = 'granted' | 'denied' | 'prompt' | 'unavailable';

export interface PlatformPermissionsStatus {
  camera: PermissionStatusValue;
  notifications: PermissionStatusValue;
}

export interface NotificationRuntimeStatus {
  permission: PermissionStatusValue;
  scheduledCount: number;
  mode: 'native' | 'web' | 'unavailable';
}

@Injectable({
  providedIn: 'root'
})
export class NativePlatformService {
  private webTimers: number[] = [];

  async getNotificationRuntimeStatus(): Promise<NotificationRuntimeStatus> {
    const permission = this.isNative()
      ? await this.checkNativeNotificationPermission()
      : this.checkWebNotificationPermission();
    if (this.isNative()) {
      try {
        const pending = await LocalNotifications.getPending();
        return { permission, scheduledCount: pending.notifications.length, mode: 'native' };
      } catch {
        return { permission, scheduledCount: 0, mode: 'native' };
      }
    }
    return {
      permission,
      scheduledCount: this.webTimers.length,
      mode: permission === 'unavailable' ? 'unavailable' : 'web'
    };
  }

  isNative(): boolean {
    return Capacitor.isNativePlatform();
  }

  /**
   * Повертає поточний статус дозволів для камери та сповіщень (нативний або веб-fallback).
   */
  async getPermissionsStatus(): Promise<PlatformPermissionsStatus> {
    if (this.isNative()) {
      const [cameraStatus, notifStatus] = await Promise.all([
        this.checkNativeCameraPermission(),
        this.checkNativeNotificationPermission()
      ]);
      return {
        camera: cameraStatus,
        notifications: notifStatus
      };
    }

    const notifications = this.checkWebNotificationPermission();
    const camera = await this.checkWebCameraPermission();
    return { camera, notifications };
  }

  /**
   * Запитує дозвіл на сповіщення та повертає оновлений статус.
   */
  async requestNotificationPermission(): Promise<PermissionStatusValue> {
    if (this.isNative()) {
      try {
        const perm = await LocalNotifications.requestPermissions();
        return this.mapCapacitorPermission(perm.display);
      } catch {
        return 'denied';
      }
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const result = await Notification.requestPermission();
        return this.mapWebNotificationPermission(result);
      } catch {
        return 'denied';
      }
    }

    return 'unavailable';
  }

  private async checkNativeCameraPermission(): Promise<PermissionStatusValue> {
    try {
      const perm = await Camera.checkPermissions();
      if (perm.camera === 'granted' || perm.photos === 'granted') {
        return 'granted';
      }
      if (perm.camera === 'denied' && perm.photos === 'denied') {
        return 'denied';
      }
      return 'prompt';
    } catch {
      return 'unavailable';
    }
  }

  private async checkNativeNotificationPermission(): Promise<PermissionStatusValue> {
    try {
      const perm = await LocalNotifications.checkPermissions();
      return this.mapCapacitorPermission(perm.display);
    } catch {
      return 'unavailable';
    }
  }

  private mapCapacitorPermission(state?: string): PermissionStatusValue {
    if (state === 'granted') return 'granted';
    if (state === 'denied') return 'denied';
    if (state === 'prompt' || state === 'prompt-with-rationale') return 'prompt';
    return 'unavailable';
  }

  private checkWebNotificationPermission(): PermissionStatusValue {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unavailable';
    }
    return this.mapWebNotificationPermission(Notification.permission);
  }

  private mapWebNotificationPermission(state: NotificationPermission): PermissionStatusValue {
    if (state === 'granted') return 'granted';
    if (state === 'denied') return 'denied';
    return 'prompt';
  }

  private async checkWebCameraPermission(): Promise<PermissionStatusValue> {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return 'prompt';
    }
    try {
      const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
      if (status.state === 'granted') return 'granted';
      if (status.state === 'denied') return 'denied';
      return 'prompt';
    } catch {
      return 'prompt';
    }
  }

  /**
   * Легка тактильна вібрація при дії (безпечна для веб-браузера).
   */
  async impactLight(): Promise<void> {
    if (!this.isNative()) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Light });
    } catch {
      // Ігноруємо помилку на непідтримуваних пристроях
    }
  }

  /**
   * Середня тактильна вібрація (завершення перетягування / створення об'єкта).
   */
  async impactMedium(): Promise<void> {
    if (!this.isNative()) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } catch {
      // Ігноруємо помилку на непідтримуваних пристроях
    }
  }

  /**
   * Тактильний відгук при перемиканні вкладок.
   */
  async selectionChanged(): Promise<void> {
    if (!this.isNative()) return;
    try {
      await Haptics.selectionChanged();
    } catch {
      // Ігноруємо помилку на непідтримуваних пристроях
    }
  }

  /**
   * Вибір або зйомка фото аватара через @capacitor/camera (Prompt: Камера або Галерея).
   * Повертає Data URL, `null` при скасуванні, або кидає помилку, якщо потрібен веб-fallback.
   */
  async pickAvatarFromNativeCamera(): Promise<{ status: 'selected'; dataUrl: string } | { status: 'cancelled' } | { status: 'fallback' }> {
    if (!this.isNative()) {
      return { status: 'fallback' };
    }

    try {
      const photo = await Camera.getPhoto({
        quality: 85,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Prompt,
        promptLabelHeader: 'Фото профілю',
        promptLabelPhoto: 'Вибрати з галереї',
        promptLabelPicture: 'Зробити фото',
        promptLabelCancel: 'Скасувати'
      });

      if (photo?.dataUrl) {
        return { status: 'selected', dataUrl: photo.dataUrl };
      }
      return { status: 'cancelled' };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      if (message.includes('cancel') || message.includes('user cancelled')) {
        return { status: 'cancelled' };
      }
      return { status: 'fallback' };
    }
  }

  /**
   * Синхронізує локальні сповіщення за 15 хвилин до початку майбутніх подій.
   */
  async syncEventReminders(events: ScheduleEvent[], enabled: boolean): Promise<NotificationSyncResult> {
    this.clearWebTimers();

    if (!enabled) {
      if (this.isNative()) {
        try {
          await LocalNotifications.cancelAll();
        } catch {
          // Ігноруємо помилку при скасуванні
        }
      }
      return { scheduledCount: 0, mode: 'disabled', permissionGranted: true };
    }

    const nowMs = Date.now();
    const upcoming = events
      .map((evt, index) => {
        const triggerAt = this.computeReminderDate(evt.date, evt.startTime || evt.time);
        return { evt, triggerAt, id: this.toNotificationId(evt.id, index) };
      })
      .filter(item => item.triggerAt !== null && item.triggerAt.getTime() > nowMs + 1000)
      .slice(0, 50);

    if (this.isNative()) {
      try {
        let perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') {
          perm = await LocalNotifications.requestPermissions();
        }
        if (perm.display !== 'granted') {
          return { scheduledCount: 0, mode: 'denied', permissionGranted: false };
        }

        await LocalNotifications.cancelAll();

        if (upcoming.length > 0) {
          const notifications: LocalNotificationSchema[] = upcoming.map(item => ({
            id: item.id,
            title: `Скоро подія: ${item.evt.buildingName}`,
            body: `${item.evt.startTime || item.evt.time} — ${item.evt.description || 'Запланована подія'} (через 15 хв)`,
            schedule: {
              at: item.triggerAt!,
              allowWhileIdle: true
            }
          }));

          await LocalNotifications.schedule({ notifications });
        }

        return { scheduledCount: upcoming.length, mode: 'native', permissionGranted: true };
      } catch {
        return { scheduledCount: 0, mode: 'denied', permissionGranted: false };
      }
    }

    // Веб-fallback для браузера без нативного оточення Capacitor
    let webGranted = false;
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        webGranted = true;
      } else if (Notification.permission === 'default') {
        try {
          const perm = await Notification.requestPermission();
          webGranted = perm === 'granted';
        } catch {
          webGranted = false;
        }
      }
    }

    // Плануємо таймери в межах поточної веб-сесії (до 24 год)
    const maxTimeoutMs = 24 * 60 * 60 * 1000;
    if (webGranted) {
      for (const item of upcoming) {
        const delay = item.triggerAt!.getTime() - nowMs;
        if (delay > 0 && delay <= maxTimeoutMs) {
          const timerId = window.setTimeout(() => {
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(`Скоро подія: ${item.evt.buildingName}`, {
                body: `${item.evt.startTime || item.evt.time} — ${item.evt.description || 'Запланована подія'}`
              });
            }
          }, delay);
          this.webTimers.push(timerId);
        }
      }
    }

    return {
      scheduledCount: this.webTimers.length,
      mode: 'web',
      permissionGranted: webGranted
    };
  }

  private clearWebTimers(): void {
    for (const id of this.webTimers) {
      window.clearTimeout(id);
    }
    this.webTimers = [];
  }

  private computeReminderDate(isoDate: string, timeStr: string): Date | null {
    if (!isoDate) return null;
    const dateParts = isoDate.split('-');
    const minutes = parseTimeToMinutes(timeStr);
    if (dateParts.length !== 3 || minutes === null) return null;

    const year = Number(dateParts[0]);
    const month = Number(dateParts[1]) - 1;
    const day = Number(dateParts[2]);
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;

    const eventDate = new Date(year, month, day, hours, mins, 0, 0);
    if (Number.isNaN(eventDate.getTime())) return null;

    // Нагадування за 15 хвилин до початку події
    return new Date(eventDate.getTime() - 15 * 60 * 1000);
  }

  private toNotificationId(rawId: string, fallbackIndex: number): number {
    let hash = 0;
    for (let i = 0; i < rawId.length; i++) {
      hash = ((hash << 5) - hash + rawId.charCodeAt(i)) | 0;
    }
    const positive = Math.abs(hash) % 2000000000;
    return positive > 0 ? positive : fallbackIndex + 1;
  }
}
