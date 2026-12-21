import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';
import { SecondaryButton } from '../../../components/ui/index';

import { ArrowDownLeft, ArrowUpRight, ChevronDown, CircleCheck, CircleHelp, Target, TriangleAlert } from 'lucide-react';
import wallet from './wallet.svg';
import { compareMoney } from '../../../utils/money';

const fundingLabels={legacy_replacement:'שינוי רשום מהחלפת מסגרת היסטורית',manual:'הוספות ידניות עצמאיות',advances:'מקדמות משויכות',deductions:'הפחתות ידניות',
  corrections:'תיקוני מסגרת כוללת',carryover:'העברה לקטגוריות מהחודש הקודם',returned:'יתרה שחזרה לכסף לא מוקצה',
  income:'שינויים שנרשמו ברכיב ההכנסה',settlement:'הסדרת פערי מימון',legacy:'מימון מיובא היסטורי',savings:'תנועות חיסכון',other:'התאמות נוספות'};

const statusLabels={awaiting:'ממתין לתקבול',overdue:'מועד התקבול עבר',partial:'התקבל חלקית',complete:'התקבל במלואו',no_more:'לא צפוי תשלום נוסף',
  matched:'משויך למקור',unexpected:'הכנסה בלתי צפויה',excluded:'הוחרג ממימון החודש',included:'נכלל במימון החודש',
  ambiguous:'השיוך דורש בירור',corrected:'התקבול השתנה ונדרש בירור'};

const processingLabels={pending:'התאמת ההכנסות ממתינה לעיבוד.',failed:'ההתאמה נכשלה. יש לבדוק את התקבולים ולנסות שוב.',
  activation_required:'השינוי במימון ממתין להפעלה מאושרת.',historical_review:'תיקון בחודש סגור ממתין לסקירה היסטורית.'};

function Amount({value,signed=false,colorize=false}) {
  return value==null ? <span aria-label="טרם נקבע">—</span> :
    <BudgetMoneyAmount value={value} signed={signed} colorize={colorize} maximumFractionDigits={20}/>;
}

function Metric({name,value,signed=false}) {
  return <div><dt>{name}</dt><dd><Amount value={value} signed={signed} colorize={signed}/></dd></div>;
}

function BudgetOverview({ data, commandUncertain, onReview, onRelease, onReviewPlan }) {
  const { calculation: c, planning: plan, funding: f } = data;
  const missing = plan.unresolved_categories?.length ?? 0;
  const gap = f.outstanding != null && f.outstanding !== '0.00';
  const expected = plan.expected_result;
  const sign = expected == null ? null : compareMoney(expected);
  return <div className="budget-owner-overview monthly-overview">
    <div className="monthly-balances">
      <section className="monthly-card monthly-actual" aria-label="הכנסות והוצאות בפועל">
        <img src={wallet} alt="" />
        <h2>מאזן בפועל</h2>
        <div className="monthly-total"><Amount value={plan.actual_result} signed /></div>
        <dl className="monthly-stats">
          <Metric name={<><ArrowDownLeft size={16} />הכנסות בפועל</>} value={c.actual} />
          <Metric name={<><ArrowUpRight size={16} />הוצאות בפועל</>} value={plan.expenses} />
        </dl>
      </section>
      <section className="monthly-card monthly-projected" aria-label="תכנון לכל החודש">
        <h2><Target size={19} />מאזן צפוי לסוף החודש</h2>
        {missing > 0 ? (
          <div className="monthly-pending" role="status">
            <strong>{missing === 1 ? 'חסר תכנון בקטגוריה אחת' : `חסר תכנון ב־${missing} קטגוריות`}</strong>
            <button type="button" onClick={onReviewPlan} aria-label={missing === 1 ? `לבדיקת התקציב של ${plan.unresolved_categories[0].name}` : undefined}>לבדיקה</button>
          </div>
        ) : (
          <div className="monthly-total" data-tone={sign < 0 ? 'negative' : sign > 0 ? 'positive' : 'neutral'}>
            {expected == null ? <span className="monthly-unknown">אין סכום מלא</span> :
              <><Amount value={expected} signed />
                <span className="monthly-pill">{sign < 0 ? 'גירעון צפוי' : sign > 0 ? 'עודף צפוי' : 'מאוזן'}</span></>}
          </div>
        )}
        <dl className="monthly-stats">
          <Metric name="הכנסות צפויות" value={plan.effective} />
          <Metric name="הוצאות מתוכננות" value={plan.planned} />
        </dl>
      </section>
    </div>
    <section className={`monthly-notice ${gap ? 'has-gap' : f.outstanding == null ? 'is-unknown' : ''}`} aria-label="מצב המימון">
      <div className="monthly-funding" role={gap ? 'alert' : undefined}>
        {f.outstanding == null ? <CircleHelp size={21} /> : gap ? <TriangleAlert size={21} /> : <CircleCheck size={21} />}
        {gap ? <>
          <strong>סגירת החודש חסומה</strong>
          <span>{f.replacement_after_release === '0.00'
            ? <>חסרים <Amount value={f.outstanding} /> לכיסוי הסכומים שהוקצו לקטגוריות.</>
            : <>פער מימון להסדרה · <Amount value={f.outstanding} /></>}</span>
        </> : <>
          <strong>{f.outstanding == null ? 'מצב המימון אינו ידוע' : 'אין פער מימון'}</strong>
          <dl><Metric name="כסף זמין להקצאה" value={commandUncertain ? null : f.capacity} /></dl>
        </>}
      </div>
      {gap && f.release_required !== '0.00' && (
        <button className="monthly-release" type="button" onClick={onRelease}>לסקירת ההקצאות</button>
      )}
      <details>
        <summary>פירוט המימון <ChevronDown size={16} /></summary>
        {gap && <div className="monthly-gap-detail">
          <p>{f.cause && <>{f.cause} · </>}המסגרת הרשומה היא <Amount value={f.posted}/>.</p>
          <p>אפשר לשחרר עד <Amount value={f.release_required}/> מהקצאות או להשיב מימון לגיטימי. מימון חדש ישמש תחילה להסדרת הפער.</p>
          {f.replacement_after_release!=='0.00' && <p>גם לאחר שחרור מלוא ההקצאות נדרש מימון של <Amount value={f.replacement_after_release}/>.</p>}
        </div>}
        <dl className="budget-plan-metrics" aria-label="סיכום מסגרת התקציב">
          {gap && <Metric name="כסף זמין להקצאה" value={commandUncertain ? null : f.capacity} />}
          <Metric name="מימון נתמך" value={f.supported} />
          <Metric name="הוקצה לקטגוריות" value={f.allocated} />
        </dl>
        <h3>מקורות המימון ויתרות הקטגוריות</h3>
        <dl className="budget-owner-facts"><Metric name="מימון תקציבי רשום" value={f.posted}/><Metric name="יעד מימון חתום" value={f.signed_target}/>
          <Metric name="סך יתרות שנכנסו מחודש קודם" value={f.incoming}/><Metric name="מימון שנשמר בקטגוריות לא פעילות" value={f.retained}/>
          <Metric name="יתרות חיוביות בקטגוריות פעילות" value={f.positive_balances}/><Metric name="חריגות בקטגוריות פעילות" value={f.deficits}/>
          <Metric name="רזרבה תקציבית ישנה" value={f.reserve}/></dl>
        {f.retained_categories.map(row=><p key={row.id}>{row.name} · הקצאה שנשמרה בקטגוריה לא פעילה <Amount value={row.amount}/></p>)}
        <h3>הרכב הרישומים החתומים</h3><dl className="budget-owner-facts">{Object.entries(f.sources).map(([k,v])=><Metric key={k} name={fundingLabels[k]} value={v} signed/>)}</dl>
        {data.advances.map(a=><p key={a.entry}>מקדמה #{a.entry} · קיזוז מרכיב ההכנסה <Amount value={a.amount}/> · מכוסה <Amount value={a.covered}/> · ללא תמיכה <Amount value={a.unsupported}/></p>)}
      </details>
    </section>
    <IncomeDetails data={data} onReview={onReview} />
    <div className="monthly-notices">
      {!data.approved && <p>טרם אושרה תחזית לחודש זה. ההכנסה בפועל מוצגת גם לפני האישור.</p>}
      {plan.overlap && <p role="status">ייתכן שתקבול שכבר התקבל שייך להכנסה שעדיין צפויה. יש לבדוק את השיוך לפני חישוב המאזן הצפוי.</p>}
      {commandUncertain && <p role="status">תוצאת פעולה בתקציב טרם אומתה. יש לבדוק את הפעולה באזור הבירור לפני הקצאה נוספת.</p>}
      {processingLabels[data.status] && <p role="status">{processingLabels[data.status]}</p>}
      {f.held && <p>הקצאת כסף נוסף מעוכבת עד לאימות ההתאמה. <button type="button" onClick={()=>onReview(null)}>לסקירת התאמת ההכנסות</button></p>}
      {data.needs_review>0 && <p>נדרשת סקירה של {data.needs_review} תקבולים. <button type="button" onClick={()=>onReview(null)}>בירור תקבולים</button></p>}
      {data.historical && <p>נדרש בירור היסטורי של ההכנסות. הרישום הסגור נשמר.</p>}
      {data.approved && data.reconciliation_enabled===false && <p role="status">התאמת המימון אינה פעילה. יש לבדוק שינויים ממתינים לפני הסתמכות על היתרה.</p>}
      {!data.can_publish && <p className="budget-dashboard-note">פרסום מימון לפי התחזית אינו פעיל. ניתן להגדיר הכנסות ולשמור טיוטה בחודש פתוח.</p>}
    </div>
  </div>;
}

function IncomeDetails({ data, onReview }) {
  const { calculation: c, funding: f } = data;
  const unresolved = data.receipts.filter(r => !r.line);
  return <details className="monthly-income"><summary>תחזית, תקבולים ומקורות הכנסה</summary>
    <dl className="budget-owner-facts">
      <Metric name="הצעה אוטומטית מקורית" value={c.suggested}/><Metric name="תחזית מאושרת מקורית" value={c.original}/>
      <Metric name="תחזית מאושרת עדכנית" value={c.latest}/>{c.draft!=null && <Metric name="טיוטה אחרונה" value={c.draft}/>}
      <Metric name="הכנסה בפועל שנכללה במימון המאומת" value={c.funded_actual}/>{(f.held || !data.approved) && <Metric name="הכנסה שנבחרה בסקירה" value={c.included}/>}<Metric name="הכנסה שהוחרגה ממימון" value={c.excluded}/>
      <Metric name="הכנסה הממתינה להחלטה" value={c.undecided}/><Metric name="הכנסות שעדיין צפויות" value={c.remaining}/>
      <Metric name="מימון הכנסות מעודכן לפי הסקירה" value={c.effective_income}/><Metric name="הפרש מהתחזית המקורית" value={c.variance} signed/>
    </dl>
    {c.remainder!=='0.00' && <p>שארית בחודש לאחר חישוב המימון <Amount value={c.remainder}/></p>}
    {c.coverage.some(m=>!m.reliable) && <p>חסר כיסוי היסטורי מאומת בחודשים <bdi>{c.coverage.filter(m=>!m.reliable).map(m=>m.month).join(', ')}</bdi>. פרטי החישוב זמינים בתחזית.</p>}
    {data.sources.map(source=><details key={source.id} className="budget-source-details"><summary>{source.label} · {statusLabels[source.status]}</summary>
      <dl className="budget-owner-facts"><Metric name="צפי למקור" value={source.forecast}/><Metric name="תקבולים ששויכו" value={source.actual}/>
        <Metric name="הכנסה שנותרה צפויה" value={source.remaining}/><Metric name="תרומה מדויקת לפני עיגול חודשי" value={source.effective}/></dl>
      <p>{source.dates?.length ? 'מועד צפוי · '+source.dates.join(', ') : 'לא נקבע מועד קבלה'} · {source.historically_eligible?'הקטגוריה כלולה בתחזית ההיסטורית':'הקטגוריה אינה כלולה בתחזית ההיסטורית'}</p>
      {data.receipts.filter(r=>r.line===source.id).map(r=><Receipt key={r.id} row={r} onReview={onReview}/>)}
      <SecondaryButton onClick={()=>onReview({kind:'line',subject:source.id})}>סקירת הצפי של {source.label}</SecondaryButton>
    </details>)}
    {unresolved.map(r=><Receipt key={r.id} row={r} onReview={onReview}/>)}
    {data.pending.map(r=><p key={r.id}>תצפית #{r.id} · <bdi>{r.date}</bdi> · ממתינה לאישור תנועה</p>)}
    {!data.sources.length && !data.receipts.length && !data.pending.length && <p>אין מקורות צפויים או תקבולים לסקירה בחודש זה.</p>}
  </details>;
}

function Receipt({row:r,onReview}) {
  return <p className="budget-dashboard-receipt">תקבול #{r.id} · <bdi>{r.date}</bdi> · <Amount value={r.amount}/> · {statusLabels[r.state]}
    {' · '}{r.historically_eligible?'כשיר לתחזית היסטורית':'מחוץ לתחזית ההיסטורית'} {r.exclusion_reason}
    <SecondaryButton onClick={()=>onReview({kind:'receipt',subject:r.id})}>בירור תקבול {r.id}</SecondaryButton></p>;
}

export default BudgetOverview;
