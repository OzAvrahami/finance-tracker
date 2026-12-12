import './budgetSettings.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PiggyBank, Pencil } from 'lucide-react';
import { Alert, Dialog, MoneyAmount, PrimaryButton, SecondaryButton, Select, TextField } from '../../../components/ui/index';
import { getSettingsCategories, getSavingsAccounts, setSettingsCategoryUnusedBalancePolicy, setSettingsCategoryRecurringBudget } from '../services/budgetApi';
import { SettingsEmpty, SettingsLoadError, SettingsSkeleton, SettingsStatusBadge } from '../../../components/settings/SettingsComponents';

const BudgetSettingsTab = ({closeCategory,onPolicySaved} = {}) => {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [recurringTarget, setRecurringTarget] = useState(null);
  const [recurringAmount, setRecurringAmount] = useState('');
  const [recurringSaving, setRecurringSaving] = useState(false);
  const [recurringError, setRecurringError] = useState('');
  const [policySavingId, setPolicySavingId] = useState(null);
  const [policyError, setPolicyError] = useState('');
  const [policyTarget, setPolicyTarget] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [destination, setDestination] = useState('');

  const loadCategories = useCallback(async () => {
    setLoadError(false);
    try {
      const response = await getSettingsCategories();
      setCategories(Array.isArray(response.data) ? response.data : []);
      return true;
    } catch {
      setLoadError(true);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(()=>{
    if (!closeCategory || loading || loadError) return;
    const input=document.getElementById('unused-policy-'+closeCategory);
    input?.focus();
    input?.scrollIntoView?.({block:'center'});
  },[closeCategory,loading,loadError]);
  const expenseCategories = useMemo(
    () => categories.filter((category) => category.type === 'expense'),
    [categories],
  );

  const configuredCount = useMemo(
    () => expenseCategories.filter((category) => category.recurring_budget_amount != null).length,
    [expenseCategories],
  );

  const openRecurring = (category) => {
    setRecurringTarget(category);
    setRecurringAmount(category.recurring_budget_amount ?? '');
    setRecurringError('');
  };

  const closeRecurring = () => {
    if (recurringSaving) return;
    setRecurringTarget(null);
    setRecurringAmount('');
    setRecurringError('');
  };

  const saveRecurring = async (amount) => {
    if (!recurringTarget || recurringSaving) return;
    setRecurringSaving(true);
    setRecurringError('');
    try {
      await setSettingsCategoryRecurringBudget(recurringTarget.id, { amount });
      setRecurringTarget(null);
      setRecurringAmount('');
      await loadCategories();
    } catch (error) {
      setRecurringError(error.response?.data?.error || 'שמירת התקציב החוזר נכשלה. הסכום נשמר וניתן לנסות שוב.');
    } finally {
      setRecurringSaving(false);
    }
  };

  const savePolicy = async (category, policy, savingsAccountId = null) => {
    if (policy === 'savings_account' && !savingsAccountId) {
      setPolicyTarget(category); setDestination(category.savings_account_id || ''); setPolicyError('');
      try { setAccounts((await getSavingsAccounts()).data); } catch { setPolicyError('טעינת חשבונות החיסכון נכשלה. סגרו ונסו שוב.'); }
      return;
    }
    if (policySavingId != null || !category.is_active) return;
    setPolicySavingId(category.id);
    setPolicyError('');
    try {
      await setSettingsCategoryUnusedBalancePolicy(category.id, {
        policy: policy || null,
        savings_account_id: savingsAccountId,
      });
      setPolicyTarget(null);
      if (String(category.id)===closeCategory && onPolicySaved) onPolicySaved();
      else await loadCategories();
    } catch (error) {
      setPolicyError(error.response?.data?.error || 'שמירת מדיניות היתרה נכשלה. אפשר לנסות שוב.');
    } finally {
      setPolicySavingId(null);
    }
  };

  if (loading) return <SettingsSkeleton label="טעינת הגדרות תקציב" />;

  if (loadError) {
    return <SettingsLoadError title="טעינת הגדרות התקציב נכשלה" onRetry={loadCategories} />;
  }

  return (
    <section className="settings-section" aria-label="הגדרות תקציב">
      <div className="settings-budget-header">
        <div>
          <h2>תקציב חודשי חוזר</h2>
          <p>
            הגדירו את סכום הפתיחה החודשי לכל קטגוריית הוצאה. ההגדרות יוצגו בעמוד התקציב
            ויוחלו רק בפעולה מפורשת.
          </p>
        </div>
        <span className="settings-toolbar__count">
          {configuredCount} מתוך {expenseCategories.length} מוגדרות
        </span>
      </div>

      {expenseCategories.length === 0 ? (
        <SettingsEmpty
          icon={PiggyBank}
          title="אין קטגוריות הוצאה להגדרה"
          description="אפשר ליצור קטגוריית הוצאה בלשונית הקטגוריות ולאחר מכן להגדיר לה תקציב חודשי חוזר."
        />
      ) : (
        <div className="settings-budget-records" aria-label="תקציבים חודשיים חוזרים">
          {expenseCategories.map((category) => {
            const configured = category.recurring_budget_amount != null;
            return (
              <article
                key={category.id}
                className={`settings-budget-record${category.is_active ? '' : ' is-inactive'}`}
                aria-label={`${category.name} — תקציב חודשי חוזר`}
              >
                <span className="settings-record__icon" aria-hidden="true">
                  {category.icon || '🏷️'}
                </span>
                <div className="settings-budget-record__identity">
                  <h3>{category.name}</h3>
                  <SettingsStatusBadge active={category.is_active} feminine />
                </div>
                <div className="settings-budget-record__configuration">
                  <span className="settings-budget-record__label">סכום חודשי חוזר</span>
                  {configured ? (
                    <strong className="settings-budget-record__value">
                      <MoneyAmount
                        value={category.recurring_budget_amount}
                        minimumFractionDigits={0}
                        maximumFractionDigits={2}
                      />
                      <span> לחודש</span>
                    </strong>
                  ) : (
                    <span className="settings-budget-record__unset">לא הוגדר</span>
                  )}
                </div>
                <div className="settings-budget-record__carryover">
                  <label className="settings-budget-record__label" htmlFor={`unused-policy-${category.id}`}>
                    מה קורה ליתרה שלא נוצלה?
                  </label>
                  <select
                    id={`unused-policy-${category.id}`}
                    className="settings-budget-policy-select"
                    value={category.unused_balance_policy || ''}
                    disabled={!category.is_active || Boolean(category.savings_role) || policySavingId === category.id}
                    onChange={(event) => savePolicy(category, event.target.value)}
                  >
                    <option value="">לא הוגדר</option>
                    <option value="carry_forward">העבר לקטגוריה בחודש הבא</option>
                    <option value="savings">רזרבה תקציבית ישנה — ללא תנועת כסף</option>
                    <option value="savings_account">הפקד לחשבון חיסכון נבחר</option>
                    <option value="return_to_unallocated">החזר לכסף פנוי בחודש הבא</option>
                  </select>
                  {category.unused_balance_policy === 'savings_account' && <SecondaryButton size="sm" onClick={() => savePolicy(category, 'savings_account')}>בחירת יעד חיסכון · {category.savings_account_id}</SecondaryButton>}
                </div>
                <SecondaryButton
                  type="button"
                  size="sm"
                  className="settings-budget-record__action"
                  aria-label={`${configured ? 'עריכת' : 'הגדרת'} תקציב חוזר עבור ${category.name}`}
                  onClick={() => openRecurring(category)}
                >
                  <Pencil size={14} aria-hidden="true" />
                  {configured ? 'עריכה' : 'הגדרה'}
                </SecondaryButton>
              </article>
            );
          })}
        </div>
      )}

      {policyError && <Alert variant="error" urgent>{policyError}</Alert>}

      <div className="settings-note">
        שינוי תקציב חוזר משפיע רק על חודשים שטרם אותחלו. מדיניות יתרה משפיעה רק על סגירות עתידיות; העברה או חיסכון מתבצעים רק באישור מפורש בעמוד התקציב ואינם משנים היסטוריה קיימת.
      </div>

      <Dialog open={Boolean(policyTarget)} onClose={() => setPolicyTarget(null)} title={`יעד חיסכון — ${policyTarget?.name || ''}`} closeDisabled={policySavingId != null} footer={<><SecondaryButton onClick={() => setPolicyTarget(null)} disabled={policySavingId != null}>חזרה</SecondaryButton><PrimaryButton disabled={!destination} loading={policySavingId != null} onClick={() => savePolicy(policyTarget, 'savings_account', destination)}>שמירת יעד</PrimaryButton></>}>
        <p>ההפקדה תתבצע רק בסקירה ובאישור מפורש בעמוד התקציב, עם אמצעי תשלום ותאריך. אין העברה אוטומטית.</p>
        <Select label="חשבון חיסכון יעד" value={destination} onValueChange={setDestination} placeholder="בחירת חשבון">{accounts.map(a => <option key={a.account_id} value={a.account_id} disabled={a.status !== 'active'}>{a.name}{a.status !== 'active' ? ' — בארכיון' : ''}</option>)}</Select>
        {policyError && <Alert variant="error" urgent>{policyError}</Alert>}
      </Dialog>
      <Dialog
        open={Boolean(recurringTarget)}
        onClose={closeRecurring}
        title={recurringTarget ? `תקציב חוזר — ${recurringTarget.name}` : 'תקציב חוזר'}
        size="sm"
        className="settings-dialog"
        closeDisabled={recurringSaving}
        footer={(
          <>
            <PrimaryButton
              type="button"
              loading={recurringSaving}
              loadingText="שומר..."
              disabled={recurringAmount === ''}
              onClick={() => saveRecurring(recurringAmount)}
            >
              שמירת תקציב חוזר
            </PrimaryButton>
            {recurringTarget?.recurring_budget_amount != null && (
              <SecondaryButton
                type="button"
                disabled={recurringSaving}
                onClick={() => saveRecurring(null)}
              >
                השבתת תקציב חוזר
              </SecondaryButton>
            )}
            <SecondaryButton type="button" disabled={recurringSaving} onClick={closeRecurring}>
              ביטול
            </SecondaryButton>
          </>
        )}
      >
        <div className="settings-dialog__form">
          <p>הסכום מוצע לחודש חדש בלבד ומוחל רק בפעולה מפורשת מעמוד התקציב. חודשים היסטוריים לא משתנים.</p>
          <TextField
            id="category-recurring-budget-amount"
            label="סכום חודשי חוזר"
            type="text"
            inputMode="decimal"
            technicalLtr
            pattern="(?:0|[1-9]\d*)(?:\.\d{1,2})?"
            value={recurringAmount}
            onValueChange={setRecurringAmount}
            disabled={recurringSaving}
            required
            helperText="אפס הוא תקציב חוזר מפורש; השבתה מסירה את ברירת המחדל בלבד."
          />
          {recurringError && <Alert variant="error" urgent>{recurringError}</Alert>}
        </div>
      </Dialog>
    </section>
  );
};

export default BudgetSettingsTab;
