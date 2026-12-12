import { useContext, useEffect, useState } from 'react';
import { useInRouterContext, useNavigate, useSearchParams } from 'react-router-dom';
import { CreditCard, PiggyBank, ShoppingBasket, Tags } from 'lucide-react';
import { GlassCard, Tab, TabList, TabPanel, Tabs } from '../../components/ui';
import { PageHeaderContext } from '../../context/PageHeaderContext';
import { BudgetSettingsTab } from '../../features/budget';
import CategoriesTab from './CategoriesTab';
import PaymentSourcesTab from './PaymentSourcesTab';
import ShoppingSettingsTab from './ShoppingSettingsTab';
import FlowlinkBindingsTab from './FlowlinkBindingsTab';
import './Settings.css';
// Vite embeds only this metadata value in the loaded frontend artifact.
import { version as appVersion } from '../../../package.json';

const TABS = [
  { key: 'categories', label: 'קטגוריות', icon: <Tags size={16} aria-hidden="true" /> },
  { key: 'budget', label: 'תקציב', icon: <PiggyBank size={16} aria-hidden="true" /> },
  { key: 'payment-sources', label: 'אמצעי תשלום', icon: <CreditCard size={16} aria-hidden="true" /> },
  { key: 'shopping', label: 'הגדרות קניות', icon: <ShoppingBasket size={16} aria-hidden="true" /> },
  { key: 'flowlink', label: 'FlowLink', icon: <CreditCard size={16} aria-hidden="true" /> },
];

function RoutedSettings() {
  const [params]=useSearchParams();
  const navigate=useNavigate();
  const month=params.get('closeMonth'),category=params.get('category');
  const origin=/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && /^\d+$/.test(category) ? {month,category} : null;
  const back=origin ? ()=>navigate('/budget?'+new URLSearchParams({month,closeReview:'1',category})) : undefined;
  return <SettingsContent key={params.toString()} origin={origin} onReturn={back} initialTab={origin && params.get('tab')==='budget'?'budget':'categories'}/>;
}
const Settings=()=>useInRouterContext()?<RoutedSettings/>:<SettingsContent/>;
const SettingsContent = ({origin,onReturn,initialTab='categories'}) => {
  const { setPageHeader } = useContext(PageHeaderContext);
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    setPageHeader({
      title: 'הגדרות',
      subtitle: 'קטגוריות, תקציב, אמצעי תשלום והגדרות קניות',
    });
  }, [setPageHeader]);

  return (
    <div className="settings-page" dir="rtl">
      {origin && <button type="button" onClick={onReturn}>חזרה לסקירת סגירת חודש {origin.month}</button>}
      <GlassCard className="settings-shell" padding="0">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="settings-tabs">
          <TabList aria-label="אזורי הגדרות" className="settings-tabs__list">
            {TABS.map(({ key, label, icon }) => (
              <Tab key={key} value={key} className="settings-tabs__tab">
                {icon}
                {label}
              </Tab>
            ))}
          </TabList>

          <TabPanel value="flowlink" className="settings-tabs__panel">
            {activeTab === 'flowlink' && <FlowlinkBindingsTab />}
          </TabPanel>
          <TabPanel value="categories" className="settings-tabs__panel">
            {activeTab === 'categories' && <CategoriesTab closeCategory={origin?.category} />}
          </TabPanel>
          <TabPanel value="budget" className="settings-tabs__panel">
            {activeTab === 'budget' && <BudgetSettingsTab closeCategory={origin?.category} onPolicySaved={onReturn} />}
          </TabPanel>
          <TabPanel value="payment-sources" className="settings-tabs__panel">
            {activeTab === 'payment-sources' && <PaymentSourcesTab />}
          </TabPanel>
          <TabPanel value="shopping" className="settings-tabs__panel">
            {activeTab === 'shopping' && <ShoppingSettingsTab />}
          </TabPanel>
        </Tabs>
      </GlassCard>
      <section className="settings-about" aria-labelledby="settings-about-heading">
        <h2 id="settings-about-heading">אודות המערכת</h2>
        <dl>
          <div><dt>גרסת האפליקציה</dt><dd><bdi dir="ltr" className="u-technical-ltr">v{appVersion}</bdi></dd></div>
        </dl>
      </section>
    </div>
  );
};

export default Settings;
