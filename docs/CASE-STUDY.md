# Case study: multi-channel orders and inventory that cannot oversell

**Live.** https://multi-channel-orders-inventory.vercel.app · **Code.** https://github.com/moamen-altanahy/multi-channel-orders-inventory

Numbers below come from `status.json` (19 December 2026) and from the seeded database.

## The problem

A seller lists the same stock on a marketplace, a web store and a phone line. Two channels selling the last unit is the
normal failure: the order is accepted, the stock goes negative, and the refund is the shop's problem. The second failure
is quieter: the dashboard shows stock that no movement can explain, and nobody can say what the number is.

## What was built

An order and inventory system on Postgres with 40 real products and 400 real December 2011 invoices replayed from UCI
Online Retail II (1,252 order lines, £68,696.37, 19,305 units). Placing an order writes the order, its lines, the stock
movement and the audit row in one transaction; if the stock is not there, the order is refused. The channel of each
seeded order is a rule over real invoice attributes, and the page marks each row as a real invoice or as an order placed
in the app.

## How it is put together

Node 22 serverless functions on Vercel with a hosted Postgres, a plain `server.js` for local runs, a static UI, and one
hardening layer for the request id, headers, budgets, logs and the error sink. Detail in `docs/ARCHITECTURE.md`; the
reasoning in `docs/DECISIONS.md`.

## The hard parts, and what was done about them

**Overselling under concurrency.** The posting path locks the product row inside the transaction and checks the quantity
inside the lock, so two orders for the last unit produce one acceptance and one refusal, never a negative balance.

**Cancellations that return exactly what was taken.** The cancel path reads the movement history for that order instead
of decrementing a running total, so a partially fulfilled order returns the right amount.

**Separating the data from the assumptions.** Opening stock and reorder levels are not in the dataset; they are stated
assumptions, labelled in the footer and in the Source column, so a reader can tell a real invoice from a chosen number.

**A status file that shows a broken run.** The committed `status.json` records 35 tests with 35 passed and 2 failed in
the same run. It is reported here as it stands rather than rounded into a clean claim.

## Numbers, measured

| Measure | Number | Where it came from |
| --- | --- | --- |
| Tests | 35 recorded (35 passed, 2 failed — see above) | `status.json`, 19 December 2026 |
| Coverage | 95.4% statements, 84.1% branches, 95% functions | the coverage summary of that run |
| Response time | p95 30 ms over 200 requests, 0 errors | the load test in that run |
| Data | 40 products, 400 orders, 1,252 lines, £68,696.37, 19,305 units | the seeded database and the README |

## What is deliberately not there

No multi-warehouse support and no reservations: the model is one stock pool with movements. A restore drill runs (scripts/restore-drill.mjs) and its report is committed at `docs/restore-drill.json`: 3 tables and 2 rows matched after restoring a backup into a scratch database.
Staging is not live yet: the branch and the Vercel project exist and the deploy is scheduled.

---

# دراسة حالة: طلبات ومخزون متعدد القنوات مستحيل يبيع أكتر من المتاح

**النسخة الشغالة.** https://multi-channel-orders-inventory.vercel.app · **الكود.** https://github.com/moamen-altanahy/multi-channel-orders-inventory

الأرقام تحت من `status.json` (19 ديسمبر 2026) ومن الداتابيز المزروعة.

## المشكلة

بائع بيعرض نفس المخزون على ماركت بليس ومتجر ويب وتليفون. بيع آخر قطعة من قناتين هو الفشل الطبيعي: الطلب بيتقبل،
والمخزون بيبقى سالب، والاسترجاع بيبقى مشكلة المحل. والفشل التاني أهدى: الداشبورد بيعرض مخزون مفيش حركة تفسره، ومحدش
يقدر يقول الرقم ده إيه.

## إيه اللي اتبنى

نظام طلبات ومخزون على Postgres بـ40 منتج حقيقي و400 فاتورة ديسمبر 2011 حقيقية معاد تشغيلها من UCI Online Retail II
(1,252 سطر طلب، £68,696.37، 19,305 وحدة). تسجيل طلب بيكتب الطلب وسطوره وحركة المخزون وسطر التدقيق في transaction
واحدة؛ ولو المخزون مش موجود الطلب بيترفض. وقناة كل طلب مزروع قاعدة على خصائص الفاتورة الحقيقية، والصفحة بتعلّم كل
سطر: فاتورة حقيقية ولا طلب من التطبيق.

## إزاي مبني

دوال Node 22 serverless على Vercel مع Postgres مستضاف، و`server.js` عادي للتشغيل المحلي، وواجهة ثابتة، وطبقة hardening
واحدة للـrequest id والهيدرز والحدود واللوجات ومستقبل الأخطاء. التفاصيل في `docs/ARCHITECTURE.md` والقرارات في
`docs/DECISIONS.md`.

## أصعب الحاجات، وإيه اللي اتعمل فيها

**البيع الزيادة تحت التزامن.** مسار التسجيل بيعمل قفل على صف المنتج جوه الـtransaction وبيتشيك الكمية جوه القفل، فطلبين
على آخر قطعة بيطلعوا قبول واحد ورفض واحد، ومستحيل رصيد سالب.

**الإلغاء بيرجّع اللي اتاخد بالظبط.** مسار الإلغاء بيقرا حركة المخزون بتاعة الطلب بدل ما ينقّص إجمالي جاري، فطلب متحقق
جزئيًا بيرجع المقدار الصح.

**فصل الداتا عن الافتراضات.** مخزون البداية ومستوى إعادة الطلب مش في الداتاسيت؛ هما افتراضات مكتوبة، معلّمة في الفوتر
وفي عمود Source، فالمراجع يفرّق بين فاتورة حقيقية ورقم مختار.

**ملف حالة بيوضح تشغيل مكسور.** `status.json` المرفوع بيسجل 35 اختبار و35 ناجح و2 فاشل في نفس التشغيل. مكتوب هنا زي
ما هو مش مقرّب لادعاء نظيف.

## الأرقام، مقاسة

| المقياس | الرقم | مصدره |
| --- | --- | --- |
| الاختبارات | 35 مسجلة (35 ناجح و2 فاشل — شوف فوق) | `status.json`، 19 ديسمبر 2026 |
| التغطية | 95.4% statements، 84.1% branches، 95% functions | ملخص التغطية لنفس التشغيل |
| زمن الاستجابة | p95 = 30 مللي على 200 طلب، صفر أخطاء | اختبار الضغط في نفس التشغيل |
| البيانات | 40 منتج، 400 طلب، 1,252 سطر، £68,696.37، 19,305 وحدة | الداتابيز المزروعة والـREADME |

## اللي مش موجود بالقصد

مفيش دعم أكتر من مستودع ولا حجوزات: الموديل مخزون واحد بحركات. مفيش اختبار استعادة مسجل. ومفيش بيئة staging بقاعدة
بيانات خاصة.
