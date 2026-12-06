# Качване и публикуване - Етап 3

## Запазване на предишния труд

1. Изтегли актуалния ZIP от https://github.com/EvaPeneva/StudyFlow (Code > Download ZIP). Разархивирай.
2. Разархивирай StudyFlow_Etap3_UPGRADE.zip върху актуалната папка, потвърди замяната на файловете. Архивът за надграждане НЕ съдържа src/supabase-config.js, WEEK_1_REPORT, WEEK_2_REPORT или RESEARCH, така че не ги презаписва.
3. Отвори актуалната папка във VS Code. Провери, че src/supabase-config.js съдържа оригиналните публични настройки. Ако са placeholder, копирай същия файл от GitHub. Не качвай тайни ключове.
4. Стартирай Live Server и изпълни docs/TEACHER_TEST_STAGE3.md. Запиши истинските резултати в WEEK_3_REPORT. Не изтривай старите две задачи.
5. Качи файловете в същото хранилище със запазени папки. Препоръчва се Git clone, копиране на надграждането, git status, git add, git commit, git push. Ако използваш GitHub web upload, качи файловете в съответните папки.

## Issues за Етап 3

Създай или актуализирай конкретни Issues: CRUD and validation; Smart priority algorithm; Dashboard and calendar; BG/EN and responsive design; Vercel deployment; Stage 3 testing and report. Възложи ги според действителната работа. Не записвай несъществуващ принос. За промяна на екипа се обърни към учителката. Затваряй само проверените задачи.

## Vercel

1. https://vercel.com/ - влез с GitHub.
2. Add New > Project > Import StudyFlow. Разреши достъп само до нужното хранилище.
3. Framework Preset: Other. Root Directory: коренът на проекта, където е index.html. Build Command: без команда; Output Directory: `.` ако трябва да се зададе. Deploy.
4. Отвори получения публичен URL в частен прозорец. В Supabase Auth URL Configuration добави нужния URL при използване на потвърждение на имейл или пренасочване.
5. Повтори петте проверки в WEEK_3_REPORT на публичния адрес. Запиши действителните резултати, адреса и линковете към личните commits. Предостави отделно тестов вход в Classroom, не в публичния GitHub.
6. Направи 4-6 истински снимки от публичния адрес: табло, задачи с BG, EN със същите данни, редакция, Умен план, Supabase тестов запис или мобилен календар. Скрий личните имейли и ключове. Или видео до 3 минути.
7. Предай GitHub, Issues, Vercel URL, доказателства, WEEK_3_REPORT, schema.sql, ER и сценарий за учителя.
