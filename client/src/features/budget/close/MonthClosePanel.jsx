import { CalendarCheck } from 'lucide-react';
import { Alert, GlassCard, PrimaryButton, SecondaryButton } from '../../../components/ui/index';
import { incomeReceiptLabels } from '../income/IncomeReceipts';
import BudgetHistoricalCorrection from '../history/HistoricalCorrection';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';

const dispositionPolicyLabel = {
  carry_forward: 'העבר לקטגוריה בחודש הבא',
  savings: 'רזרבה תקציבית ישנה — ללא תנועת כסף',
  savings_account: 'הפקדה לחשבון חיסכון נבחר',
  return_to_unallocated: 'החזר לכסף פנוי בחודש הבא',
};

const MonthClosePanel = ({ preview, loading, applying, error, onApply, onResolve, onRefresh }) => {
  if (!preview.blockers && preview.reason === 'FUNDING_OBLIGATION') return <GlassCard padding="18px">
    <h2>סקירה וסגירת חודש</h2><Alert>{preview.close_guidance}</Alert>
  </GlassCard>;
  if (preview.close_lifecycle && preview.close_lifecycle !== 'open') {
    return <GlassCard className="budget-month-close-panel" padding="18px">
      <h2><CalendarCheck size={19} aria-hidden="true" /> היסטוריית סגירת חודש</h2>
      <p role="status">{preview.close_guidance}</p>
      {(preview.close_history || []).map(h=><p key={h.operation}>פעולה {h.operation} · <time dateTime={h.at}>{new Date(h.at).toLocaleString('he-IL')}</time>
        {' · '}{h.destination}{h.reversal && ' · פעולת ביטול '+h.reversal}{h.finalization?.zero_transfer && ' · ההכנסות סוכמו ללא העברה כספית'}
        {h.finalization?.income && <> · מימון הכנסות סופי <BudgetMoneyAmount value={h.finalization.income.supported}/></>}</p>)}
      {preview.close_history && <BudgetHistoricalCorrection key={preview.source_month} month={preview.source_month} onRefresh={onRefresh}/>}
    </GlassCard>;
  }
  const deficitCount = preview.deficit_blockers?.length || 0;
  const unbudgetedCount = preview.unbudgeted_expense_blockers?.length || 0;
  const blocked = (preview.categories || []).filter((item) => item.status === 'blocked');
  const ready = (preview.categories || []).filter((item) => item.status === 'ready');
  const income = preview.final_income?.snapshot;
  const stages = new Map();
  for (const item of preview.blockers || []) {
    const title = ['income','receipt','line','observation'].includes(item.action) ? 'התאמת הכנסות לפני סגירת חודש'
      : ['advance','funding'].includes(item.action) ? 'טיפול בפערי מימון'
      : item.action==='policy' ? 'הגדרת הטיפול ביתרות'
      : ['SOURCE_DEFICIT','DESTINATION_DEFICIT','SOURCE_UNBUDGETED','UNBUDGETED_ACTUAL_EXISTS'].includes(item.code) ? 'טיפול בגירעונות ובהוצאות ללא תקציב'
      : 'בדיקת תנאי הסגירה';
    if (!stages.has(title)) stages.set(title,[]);
    stages.get(title).push(item);
  }

  return (
    <GlassCard className="budget-carryover-panel budget-month-close-panel" padding="18px">
      <div className="budget-recurring-panel__heading">
        <div>
          <h2><CalendarCheck size={19} aria-hidden="true" /> סקירה וסגירת חודש</h2>
          <p>
            הסגירה מתבצעת רק לאחר אישור מפורש. יתרות מועברות לחודש הנוכחי או לחיסכון,
            ללא שינוי תקציבי פתיחה או היסטוריה. הפקדה לחשבון חיסכון דורשת אישור נוסף ורושמת הוצאה אחת.
          </p>
        </div>
        {!preview.precision_blockers && <div className="budget-recurring-panel__totals" aria-label="סיכום סגירת חודש">
          <span>העברה לקטגוריות <strong><BudgetMoneyAmount value={preview.carry_forward_total} /></strong></span>
          <span>החזרה לכסף פנוי <strong><BudgetMoneyAmount value={preview.return_to_unallocated_total} /></strong></span>
          <span>לרזרבה הישנה <strong><BudgetMoneyAmount value={preview.savings_total} /></strong></span>
        </div>}
      </div>

      {preview.final_income && <section aria-label="התאמת הכנסות לפני סגירת חודש">
        <h3>התאמת הכנסות לפני סגירת חודש</h3>
        {preview.final_income.mode==='manual' ? <p>לחודש זה אין תחזית הכנסות מאושרת. הסקירה מבוססת על המימון הרשום.</p> :
        <><p>{preview.zero_transfer ? 'אין יתרות מוכנות להעברה. סיכום ההכנסות דורש אישור מפורש.' : 'יש להשלים את בדיקת המקורות והתקבולים לפני האישור.'}</p>
        {income && <details><summary>פירוט התאמת ההכנסות</summary><dl>
          {Object.entries({original_approved:'תחזית מקורית',approved:'תחזית מעודכנת',actual:'הכנסות מאושרות שהתקבלו',
            included:'הכנסה שנכללה במסגרת',excluded:'הכנסה שהוחרגה מהמסגרת',remaining:'הכנסות שעדיין צפויות',supported:'מימון הכנסות סופי לפי הסקירה',
            remainder:'שארית דיוק לחודש בלבד'}).map(([key,label])=><div key={key}><dt>{label}</dt><dd><bdi>{income[key]}</bdi> ₪</dd></div>)}
          </dl><h4>בדיקת מסגרת המימון</h4><p>מימון ידני עצמאי {income.funding.manual} ₪ · העברה נכנסת {income.funding.carryover} ₪ · יתרות שהוחזרו {income.funding.returned} ₪</p>
          <p>הנתונים משקפים את העיבוד שהושלם בגרסה {income.generation}. אישור הסגירה מחייב סקירה עדכנית.</p>
          {income.pending.map(o=><p key={o.id}>תצפית {o.id} · {o.acknowledged?'אושרה כלא רלוונטית לתקציב החודש וממתינה בקליטה':'ממתינה לבדיקה'}</p>)}
          {income.sources.map(s=><p key={s.id}>{s.label} · {incomeReceiptLabels[s.status]} · התקבל {s.actual} ₪ · עדיין צפוי {s.remaining} ₪</p>)}
          {income.receipts.map(r=><p key={r.id}>תקבול {r.id} · {r.date} · <bdi>{r.amount}</bdi> ₪ · {incomeReceiptLabels[r.state] || 'נדרשת בדיקת שיוך'}</p>)}
          {income.advances.map(a=><p key={a.entry}>מקדמה {a.entry} · כיסוי {a.covered} ₪ · ללא כיסוי {a.unsupported} ₪</p>)}
          {preview.approvals?.map(a=><p key={a.revision}>אישור {a.revision} · {a.amount} ₪</p>)}
          </details>}
          <SecondaryButton onClick={()=>onResolve({action:'income'})}>סקירת תקבולים ומקורות הכנסה</SecondaryButton></>}
      </section>}
      {!preview.blockers && (deficitCount > 0 || unbudgetedCount > 0) && (
        <Alert variant="warning" urgent>
          לא ניתן לסגור את החודש: {deficitCount > 0 && `${deficitCount} קטגוריות בגירעון`}
          {deficitCount > 0 && unbudgetedCount > 0 ? ' ו-' : ''}
          {unbudgetedCount > 0 && `${unbudgetedCount} הוצאות ללא תקציב`}.
        </Alert>
      )}

      {preview.blockers?.length>0 && <section aria-label="הנושאים הדורשים טיפול">
        <Alert variant="warning">{preview.blocker_summary}</Alert>
        <>{[...stages].map(([stage,items])=><section key={stage}><h4>{stage}</h4><ul className="budget-close-blockers">{items.map((b,index)=><li key={[b.code,b.category_id,b.subject,index].join('-')}>
          <strong>{b.name || b.month}</strong> {b.explanation} {b.amount && <BudgetMoneyAmount value={b.amount}/>}
          <SecondaryButton type="button" aria-label={[b.label,b.name || b.month || b.subject].filter(Boolean).join(' — ')}
            onClick={()=>onResolve(b)}>{b.label}</SecondaryButton></li>)}</ul></section>)}</>
      </section>}

      {ready.length > 0 && (
        <ul className="budget-recurring-panel__list" aria-label="יתרות לסגירת החודש">
          {ready.map((item) => (
            <li key={item.category_id}>
              <span>{item.category?.icon} {item.category?.name} · {dispositionPolicyLabel[item.policy]}{item.savings_account && ` — ${item.savings_account.name}`}</span>
              <BudgetMoneyAmount value={item.eligible_unused} />
            </li>
          ))}
        </ul>
      )}

      {!preview.blockers && blocked.length > 0 && (
        <details className="budget-carryover-panel__blocked">
          <summary>{blocked.length} יתרות דורשות הגדרה או הכנת חודש היעד</summary>
          <ul>
            {blocked.map((item) => (
              <li key={item.category_id}>
                <span>{item.category?.icon} {item.category?.name}</span>
                <span>{item.blocked_reason === 'SAVINGS_REFERENCE_INACTIVE' ? 'יעד החיסכון אינו פעיל. בחרו חשבון פעיל בהגדרות התקציב ורעננו את הסקירה.' : 'יש לבדוק את הגדרות הקטגוריה ולרענן את הסקירה.'}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {!preview.precision_blockers && <p className="budget-close-projection"><strong>יתרה צפויה לאחר הסגירה — ההעברות טרם בוצעו</strong><br/>
        {(blocked.length>0 || preview.blockers?.length>0) && <>הסכומים כוללים רק קטגוריות שמוכנות לביצוע ועשויים להשתנות לאחר הטיפול. <br/></>}
        כסף פנוי בחודש {preview.destination_month}: <BudgetMoneyAmount value={preview.destination_unallocated_before} />
        {' → '}<BudgetMoneyAmount value={preview.destination_unallocated_after} /> ·
        {preview.destination_obligation_settlement && <> להסדרת פער המימון <BudgetMoneyAmount value={preview.destination_obligation_settlement} /> · </>}
        רזרבה תקציבית ישנה: <BudgetMoneyAmount value={preview.savings_balance_after} />
      </p>}

      {preview.can_apply && (
        <div className="budget-recurring-panel__actions">
          <PrimaryButton type="button" loading={applying || loading} loadingText="סוגר..." onClick={onApply}>
            אישור וסגירת החודש
          </PrimaryButton>
        </div>
      )}
      {error && <Alert variant="error" urgent>{error} <SecondaryButton onClick={onRefresh}>רענון הסקירה</SecondaryButton></Alert>}
    </GlassCard>
  );
};

export { MonthClosePanel };
