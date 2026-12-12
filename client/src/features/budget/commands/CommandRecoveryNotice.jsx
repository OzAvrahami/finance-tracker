import { useEffect, useState } from 'react';
import { budgetReceipt, recoverHistoricalBudgetReceipt } from '../services/budgetApi';
import { acknowledgeBudgetCommand, pendingBudgetCommand, watchBudgetCommand } from './commandRecovery';

function BudgetCommandRecovery({ actor }) {
  const [intent, setIntent] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [verified,setVerified] = useState(null);
  const [commandType,setCommandType] = useState('');
  const [fingerprint,setFingerprint] = useState('');
  useEffect(() => {setVerified(null);setCommandType('');setFingerprint('');},[actor,intent?.key]);
  useEffect(() => {
    if (!actor) return;
    const update = () => {
      try {
        setIntent(pendingBudgetCommand(actor));
      } catch {
        setIntent(null);
        setMessage('לא ניתן לקרוא את מזהה הפעולה השמור. יש לאפשר אחסון בדפדפן ולבדוק שוב לפני ביצוע פעולה בתקציב.');
      }
    };
    update();
    return watchBudgetCommand(actor, update);
  }, [actor]);
  const registeredProtocol = intent?.key.startsWith('reg1.') || intent?.key.startsWith('bi1.');
  const resolve = async cancel => {
    if (busy || !intent) return;
    setBusy(true);
    try {
      const { data } = await budgetReceipt(actor, intent.key, cancel);
      if (data.state === 'cancelled' || (data.state === 'committed' && data.digest === intent.digest)) {
        await acknowledgeBudgetCommand(actor, intent.key);
        setMessage(data.state === 'committed' ? 'הפעולה נרשמה בתקציב. ניתן לרענן את הנתונים.' : 'הבקשה בוטלה. ניתן לשלוח בקשה חדשה.');
      } else {
        if (data.state === 'registered') {
          setMessage('הבקשה נרשמה. ניתן לנסות שוב עם אותם פרטים או לבטל לפני ביצוע.');
        } else if (data.state === 'unconfirmed' && registeredProtocol) {
          setMessage('טרם התקבל אישור. ניתן לבדוק שוב או לבטל את הבקשה לפני ביצוע.');
        } else {
          setMessage('יש לבדוק את היסטוריית התקציב לפי המזהה המקורי ולברר את הבעלות עם בעל החשבון לפני הגשת בקשה נוספת.');
        }
      }
    } catch (error) { setMessage(error.response?.data?.error || 'לא ניתן לברר כעת. מזהה הפעולה נשמר לבדיקה חוזרת.'); }
    finally { setBusy(false); }
  };
  async function recoverHistory(event) {
    event.preventDefault();
    if (busy || !intent || !commandType || !fingerprint) return;
    setBusy(true);
    setVerified(null);
    try {
      const {data}=await recoverHistoricalBudgetReceipt(actor,intent.key,commandType,fingerprint);
      const record=data.recorded_operation;
      if(data.state!=='historical' || data.request_key!==intent.key.toLowerCase() || record?.command_type!==commandType ||
        record.request_fingerprint!==fingerprint || !record.operation_ids?.length) throw new Error();
      setVerified({actor,key:intent.key,commandType,fingerprint});
      setMessage('נמצאה פעולה היסטורית מאומתת. מזהי הפעולות ברישום: '+record.operation_ids.join(', ')+'. לא נרשמה תנועה חדשה.');
    } catch(error) {setMessage(error.response?.data?.error || 'לא ניתן לאמת את הפעולה לפי הפרטים שסופקו. יש לבדוק את רישומי המקור.');}
    finally {setBusy(false);}
  }
  if (!actor || (!intent && !message)) return null;
  return <section dir="rtl" aria-label="בירור פעולה בתקציב">
    {intent && <p>{registeredProtocol ? 'פעולה בתקציב ממתינה לאישור. ניתן לנסות שוב עם אותם פרטים.' : 'פעולה קודמת בתקציב ממתינה לבירור.'}</p>}
    {intent && !registeredProtocol && <p>מזהה הפעולה המקורי <bdi>{intent.key}</bdi></p>}
    {intent && !registeredProtocol && <form onSubmit={recoverHistory}>
      <label>סוג הפעולה ברישום המקורי <input dir="ltr" value={commandType} onChange={e=>setCommandType(e.target.value)} required /></label>
      <label>טביעת הבקשה ברישום המקורי <input dir="ltr" value={fingerprint} onChange={e=>setFingerprint(e.target.value)} required /></label>
      <button type="submit" disabled={busy || !commandType || !fingerprint}>בירור לפי הרישום המקורי</button>
    </form>}
    <p role="status">{message}</p>
    {verified && verified.actor===actor && verified.key===intent?.key && verified.commandType===commandType && verified.fingerprint===fingerprint &&
      <button type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        try {await acknowledgeBudgetCommand(actor,verified.key);setVerified(null);setMessage('בירור הפעולה ההיסטורית הושלם.');}
        catch {setMessage('לא ניתן לעדכן כעת את הבירור המקומי. ניתן לבדוק שוב באמצעות המזהה המקורי.');}
        finally {setBusy(false);}
      }}>אישרתי שהרישום תואם לפעולה המקורית</button>}
    {intent ? <>
      <button type="button" disabled={busy} onClick={() => resolve(false)}>בדיקת מצב הפעולה</button>
      {registeredProtocol && <button type="button" disabled={busy} onClick={() => resolve(true)}>ביטול בקשה לפני ביצוע</button>}
    </> : <button type="button" onClick={() => window.location.reload()}>רענון הנתונים</button>}
  </section>;
}

export default BudgetCommandRecovery;
