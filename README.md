# Dopamine

Заказ беру үшін сайтқа өтіңіз: https://dopamine-love-center.vercel.app/

Сыйлық бокс жинау сайты (Алматы). React 18 + TypeScript + Tailwind CSS v4 + Vite.

## Скрипттер

```bash
npm install
npm run dev        # әзірлеу сервері (http://localhost:5173)
npm test           # unit tests (vitest)
npm run typecheck  # tsc
npm run build      # production build → dist/
```

## Құрылым

- `src/components/DopamineLanding.tsx` — лендинг бөлімдері
- `src/components/builder/` — бокс конструкторы (UI) және каталог деректері
- `src/lib/` — бизнес-логика (pure functions, тестілермен):
  - `dates.ts` — күнтізбелік күндер, Алматы уақыты
  - `promo.ts` — `isPromoEligible`: жеткізуге кемінде 7 күн бұрын тапсырыс → −10%
  - `pricing.ts` — `subtotal = заттар + орау`, `total = subtotal − discount` (жеткізу кірмейді)
  - `order.ts` — валидация, WhatsApp хабарламасы
- `src/config.ts` — WhatsApp нөмірі
- `tools/photo/` — тауар фотосын студиялық суретке айналдыратын CLI (`npm run photo`), сайтқа кірмейді: [tools/photo/README.md](tools/photo/README.md)

## Жеткізу

Жеткізу құны есептелмейді және жалпы сомаға қосылмайды — ол тапсырыстан кейін WhatsApp арқылы нақтыланады.
Курьерлік қызметпен интеграция жоқ.

## Деректер және басқару панелі

Бағалар, қалдықтар және тапсырыстар Supabase-те сақталады, иесі оларды `/admin` бетінде өзгертеді.
Қай дерек қайда сақталатыны (орысша): [docs/DATA.md](docs/DATA.md).

## Деплой

Vercel-ке шығару нұсқаулығы: [DEPLOY.md](DEPLOY.md).
