<div align="center">

# Геопросторовий планувальник об'єктів і подій (`Project 1.1`)

Мобільний та вебзастосунок у темній темі для інтерактивної навігації 2D-картою будівель, візуального позиціювання об'єктів, керування загальним розкладом подій і налаштування профілю користувача.

[![Ionic](https://img.shields.io/badge/Ionic-%5E9.0.0-3880FF?style=for-the-badge&logo=ionic&logoColor=white)](https://ionicframework.com/)
[![Angular](https://img.shields.io/badge/Angular-22.2.5-DD0031?style=for-the-badge&logo=angular&logoColor=white)](https://angular.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-~6.0.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Capacitor](https://img.shields.io/badge/Capacitor-%5E8.6.2-119EFF?style=for-the-badge&logo=capacitor&logoColor=white)](https://capacitorjs.com/)
[![Figma](https://img.shields.io/badge/Figma-Design%20System-F24E1E?style=for-the-badge&logo=figma&logoColor=white)](./DESIGN.md)

</div>

---

## Про проєкт

**Project 1.1** — клієнтський застосунок на базі **Ionic Angular** із класичною модульною архітектурою (`NgModules`, `standalone: false`) та реактивним керуванням станом через `RxJS BehaviorSubject` і збереженням у `localStorage`.

### Реалізований функціонал

- **Інтерактивна 2D-карта («Головний екран» — `HomePage`):**
  - Безшовна коса геометрична сітка на темному фоні (`#18181B`), побудована на чистому CSS (`repeating-linear-gradient` під кутами `45deg` та `-45deg`), яка переміщується й масштабується разом із полотном карти.
  - Ізометричні векторні SVG-маркери будівель (`Буд 1`, `Буд 2`, `Буд 3` та створені користувачем об'єкти).
  - Пошук об'єктів за назвою або адресою та динамічний лічильник будівель зверху з урахуванням відмінювання («X будинок / будинки / будинків на карті»).
  - Вільне панорамування (`Pan / Drag`) мишею або дотиком, масштабування (`+`, `-`, колесо миші в діапазоні `0.75x–1.8x`) і скидання позиції карти кнопкою центрування.

- **Режим конструктора:**
  - Перемикається кнопкою із сіткою `3×3` (`apps`) зліва знизу: при активації кнопка підсвічується акцентом `#6366F1`, а зверху з'являється індикатор `«Режим конструктора: перетягуйте будинки»`.
  - У цьому режимі клік не відкриває картку об'єкта, натомість кожен будинок можна вільно перетягувати по карті через Pointer Events із точним перерахунком піксельного зсуву під поточний `zoomLevel` та обмеженням координат у межах `5%..95%`.
  - Після завершення перетягування нові координати автоматично зберігаються у сервісі та `localStorage`.

- **Створення об'єктів і «Картка об'єкта» (Bottom Sheet):**
  - Натискання акцентної кнопки `+` (`#6366F1`) відкриває модальне вікно створення нового об'єкта (`ion-modal.create-building-modal`) із полями **Назва об'єкта**, **Графік роботи**, **Нотатки** та налаштуванням розташування (інтерактивне міні-прев'ю мапи для вибору точки кліком + синхронізовані повзунки та числові поля `X%` і `Y%`).
  - Після створення новий об'єкт миттєво з'являється на карті, оновлює верхній лічильник, зберігається в `localStorage` і показує сповіщення `ion-toast` (`«Об'єкт створено»`).
  - Клік по будинку в звичайному режимі відкриває адаптивний Bottom Sheet **«Картка об'єкта»** з перемиканням дат (`< ДД.ММ.РРРР >`), календарним вибором дати (`ion-datetime`), блоками «Графік роботи» та «Нотатки» й режимом редагування.

- **Загальний розклад (`SchedulePage`):**
  - Перемикання поточної дати (`< 01.11.2026 >`) або швидкий перехід через модальний календар `ion-datetime`.
  - Відображення кількості запланованих подій, сортування списку «За часом» (за зростанням/спаданням) та фільтрація за конкретним будинком через `ActionSheet`.
  - Коректний стан відсутності подій (`Empty State`) зі швидким поверненням до базової дати.

- **Профіль користувача (`ProfilePage`):**
  - Відображення картки користувача з круглим аватаром, ім'ям, електронною поштою, списком пунктів налаштувань і кнопкою виходу з акаунта.
  - Модальне вікно редагування профілю (`ion-modal.profile-edit-modal`) із валідацією імені та email.
  - Завантаження власного фото аватара через прихований `<input type="file" accept="image/*">` (при кліку на аватар у картці або у вікні редагування) із центрованим обрізанням та стисненням через **HTML5 Canvas API** (`256×256` px, JPEG Data URL), збереженням у `localStorage` та кнопкою видалення фото з поверненням до автоматично обчислених ініціалів.

---

## Огляд інтерфейсу

<table width="100%">
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/home-map.png" alt="Головний екран — 2D-карта та режим конструктора" width="100%" />
      <br />
      <sub><b>1. Головний екран (2D-карта)</b> — коса сітка, пошук, зум, створення об'єктів і режим конструктора</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/building-sheet.png" alt="Картка об'єкта — Bottom Sheet" width="100%" />
      <br />
      <sub><b>2. Картка об'єкта (Bottom Sheet)</b> — графік роботи, нотатки, вибір дати та редагування</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/schedule.png" alt="Загальний розклад подій" width="100%" />
      <br />
      <sub><b>3. Загальний розклад</b> — навігація за датами, сортування за часом і фільтрація</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/profile.png" alt="Екран профілю та налаштувань" width="100%" />
      <br />
      <sub><b>4. Профіль користувача</b> — редагування даних, завантаження/видалення аватара, налаштування</sub>
    </td>
  </tr>
</table>

> **Примітка:** Додайте фінальні скріншоти інтерфейсу у каталог `docs/screenshots/` з іменами `home-map.png`, `building-sheet.png`, `schedule.png` та `profile.png`, щоб вони автоматично відобразилися у таблиці вище.

---

## Архітектура та потоки даних

```mermaid
flowchart LR
    subgraph UI["Сторінки інтерфейсу (NgModules)"]
        Tabs["TabsPage (Плаваюча нижня панель)"]
        Home["HomePage (2D-карта, Конструктор, Модалки)"]
        Schedule["SchedulePage (Загальний розклад)"]
        Profile["ProfilePage (Профіль і аватар)"]
        Tabs --> Home
        Tabs --> Schedule
        Tabs --> Profile
    end

    subgraph Core["Шар даних та моделей"]
        Service["MockPlannerService"]
        Models["planner.models.ts (Building, ScheduleEvent, UserProfile)"]
        Mock["// MOCK DATA (Стартові будинки, події, профіль)"]
        Streams["RxJS BehaviorSubject (buildings$, userProfile$)"]
        Mock --> Service
        Service --> Models
        Service --> Streams
    end

    subgraph Browser["Браузерні API та збереження стану"]
        LS["localStorage (planner_buildings, planner_user_profile)"]
        Canvas["HTML5 Canvas API (Ресайз та стиснення фото 256x256 JPEG)"]
    end

    Home <-->|"Підписка, створення, оновлення координат і графіка"| Service
    Schedule <-->|"Запит подій, фільтрація за будинком і сортування"| Service
    Profile <-->|"Оновлення імені, email і Data URL аватара"| Service
    Profile -->|"Вибір файлу (input type=file)"| Canvas
    Canvas -->|"Стиснений JPEG Data URL"| Profile
    Service <-->|"Читання та персистентний запис JSON"| LS
```

---

## Дизайн-система (Dark Theme)

У застосунку використовується темна кольорова палітра згідно з [DESIGN.md](./DESIGN.md) та CSS Custom Properties у [src/theme/variables.scss](./src/theme/variables.scss):

| Колір | Токен Figma | HEX | CSS-змінна (`variables.scss`) | Призначення в інтерфейсі |
| :---: | :--- | :--- | :--- | :--- |
| ![#18181B](https://placehold.co/18x18/18181B/18181B.png) | **Background** | `#18181B` | `--app-bg-color` / `--ion-background-color` | Основний темний фон екранів, сітки карти та модальних шторок |
| ![#27272A](https://placehold.co/18x18/27272A/27272A.png) | **Surface** | `#27272A` | `--app-surface-color` / `--ion-card-background` | Плаваючий таб-бар, поля вводу, картки графіка й нотаток, бічні кнопки |
| ![#F4F4F5](https://placehold.co/18x18/F4F4F5/F4F4F5.png) | **Primary Text** | `#F4F4F5` | `--app-primary-text` / `--ion-text-color` | Заголовки екранів, назви будинків, ім'я користувача, пункти меню |
| ![#A1A1AA](https://placehold.co/18x18/A1A1AA/A1A1AA.png) | **Secondary Text** | `#A1A1AA` | `--app-secondary-text` / `--ion-color-medium` | Лічильники, плейсхолдери, підписи полів, email, другорядні іконки |
| ![#6366F1](https://placehold.co/18x18/6366F1/6366F1.png) | **Primary Action** | `#6366F1` | `--app-primary-action` / `--ion-color-primary` | Активна вкладка, кнопка `+`, активний конструктор, іконки будинків, аватар |
| ![#EF4444](https://placehold.co/18x18/EF4444/EF4444.png) | **Alert** | `#EF4444` | `--app-alert-color` / `--ion-color-danger` | Дата у картці об'єкта, повідомлення валідації, видалення фото, кнопка виходу |

### Типографіка

- **Заголовки та кнопки дій:** **`Nunito`** (`--app-font-title`, накреслення `600`, `700`, `800`).
- **Основний інтерфейсний текст, списки та форми:** **`Inter`** (`--ion-font-family`, накреслення `400`, `500`, `600`, `700`).
- Шрифти підключено через Google Fonts у [src/index.html](./src/index.html). Детальніші дизайн-домовленості наведено у [DESIGN.md](./DESIGN.md).

---

## Структура проєкту

```text
Project_1.1/
├── android/                                # Нативний проєкт Android (Capacitor)
├── docs/
│   └── first-screens.md                    # Специфікація базових екранів і сценаріїв
├── src/
│   ├── app/
│   │   ├── home/                           # Головний екран: 2D-карта, конструктор, створення та картка об'єкта
│   │   │   ├── home-routing.module.ts
│   │   │   ├── home.module.ts
│   │   │   ├── home.page.html
│   │   │   ├── home.page.scss
│   │   │   ├── home.page.spec.ts
│   │   │   └── home.page.ts
│   │   ├── models/
│   │   │   └── planner.models.ts           # Інтерфейси Building, ScheduleEvent, UserProfile та утиліти дат/ініціалів
│   │   ├── pages/
│   │   │   ├── profile/                    # Сторінка профілю, редагування даних і завантаження аватара
│   │   │   ├── schedule/                   # Сторінка загального розкладу з фільтрами та сортуванням
│   │   │   └── tabs/                       # Оболонка навігації з плаваючим нижнім баром (3 вкладки)
│   │   ├── services/
│   │   │   └── mock-planner.service.ts     # Єдине джерело даних (// MOCK DATA, BehaviorSubject, localStorage)
│   │   ├── app-routing.module.ts           # Коренева маршрутизація ('' -> tabs/home)
│   │   ├── app.component.*                 # Кореневий компонент і базові тести
│   │   └── app.module.ts                   # Кореневий NgModule застосунку
│   ├── assets/                             # Локальні іконки та графічні ресурси
│   ├── environments/                       # Конфігурації середовищ (dev / prod)
│   ├── theme/
│   │   └── variables.scss                  # CSS-токени темної теми
│   ├── global.scss                         # Глобальні стилі, теми ion-modal, ion-datetime та ion-toast
│   ├── index.html                          # Кореневий HTML-шаблон із підключенням Nunito та Inter
│   └── main.ts                             # Точка входу Angular
├── AGENTS.md                               # Правила роботи AI-агента та архітектурні обмеження
├── DESIGN.md                               # Специфікація кольорів, типографіки й екранів із Figma
├── angular.json                            # Конфігурація збірки, тестів і лінтера Angular
├── capacitor.config.ts                     # Налаштування Capacitor (appId: io.ionic.starter, webDir: www)
├── ionic.config.json                       # Конфігурація проєкту Ionic Angular
├── package.json                            # Залежності та npm-скрипти
└── README.md                               # Документація проєкту
```

---

## Встановлення, запуск і збірка

### Передумови
- **Node.js** (LTS версія, сумісна з Angular 22) та **npm**.
- Для мобільної збірки: **Android Studio** та Android SDK.

### 1. Встановлення залежностей та локальний запуск

```bash
# 1. Встановлення npm-залежностей
npm install

# 2. Запуск локального dev-сервера (Angular CLI)
npm start
# або через Ionic CLI:
ionic serve
```

Після запуску застосунок доступний у браузері за адресою `http://localhost:4200` (або `http://localhost:8100` при використанні `ionic serve`).

### 2. Збірка під Android (Capacitor)

Конфігурація Capacitor задана у [capacitor.config.ts](./capacitor.config.ts) (`appId: 'io.ionic.starter'`, `appName: 'Project_1.1'`, `webDir: 'www'`).

```bash
# 1. Production-збірка вебчастини у директорію www/
npm run build

# 2. Синхронізація веббілда з нативним проєктом android/
npx cap sync android

# 3. Відкриття проєкту в Android Studio для запуску на емуляторі або пристрої
npx cap open android
```

### Таблиця npm-скриптів (`package.json`)

| Команда | Скрипт Angular CLI | Призначення |
| :--- | :--- | :--- |
| `npm start` | `ng serve` | Запуск локального сервера розробки |
| `npm run build` | `ng build` | Production-збірка застосунку в папку `www/` |
| `npm run watch` | `ng build --watch --configuration development` | Інкрементальна dev-збірка в режимі спостереження |
| `npm test` | `ng test` | Запуск модульних тестів (Vitest) |
| `npm run lint` | `ng lint` | Статична перевірка коду через `angular-eslint` |
| `npm run ng -- <args>` | `ng` | Прямий виклик Angular CLI |

---

## Регламент AI-асистованої розробки

Розробка та підтримка коду регламентуються файлом [AGENTS.md](./AGENTS.md):

- **Порядок погодження змін:** будь-які зміни коду або конфігурації виконуються лише після аналізу структури проєкту, формування таблиці відповідності та явного погодження плану розробником.
- **Архітектурна цілісність:** зберігається класична структура `NgModules` (`standalone: false`), стандартні компоненти Ionic, токени з [DESIGN.md](./DESIGN.md) та явна позначка тестових даних коментарем `// MOCK DATA`.
- **Межі доступу Figma MCP:** якщо Figma MCP Server не підключено у поточному середовищі або доступ до файлу обмежений, дизайн-рішення та документація спираються виключно на локальні специфікації [DESIGN.md](./DESIGN.md) та [docs/first-screens.md](./docs/first-screens.md) і надані макети без імітації прямого доступу до Figma API.
