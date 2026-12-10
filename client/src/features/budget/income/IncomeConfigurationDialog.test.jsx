import {render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {beforeEach,expect,it,vi} from 'vitest';
import IncomeConfigurationDialog from './IncomeConfigurationDialog';
import {getBudgetIncomeConfiguration,saveBudgetIncomeConfiguration} from '../services/budgetApi';

vi.mock('../services/budgetApi',()=>({getBudgetIncomeConfiguration:vi.fn(),saveBudgetIncomeConfiguration:vi.fn(),getBudgetIncomeHistory:vi.fn()}));
const response=(fingerprint,included)=>({data:{version:'1',fingerprint,categories:[{id:'9',name:'שכר',included}],sources:[],receipts:[]}});
beforeEach(()=>vi.resetAllMocks());

it('a stale category edit shows the error, retains the reason and requires a fresh review before applying',async()=>{
  getBudgetIncomeConfiguration.mockResolvedValueOnce(response('old',null)).mockResolvedValue(response('new',false));
  saveBudgetIncomeConfiguration.mockRejectedValueOnce({response:{status:409,data:{error:'הנתונים השתנו'}}}).mockResolvedValue({});
  render(<IncomeConfigurationDialog categoryId="9" onClose={()=>{}}/>);
  const user=userEvent.setup();
  await user.click(await screen.findByLabelText('כלול בחישוב תחזית ההכנסות'));
  await user.type(screen.getByLabelText(/סיבה לשינוי/),'בדיקה');
  await user.click(screen.getByRole('button',{name:'אישור ושמירה'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('הנתונים השתנו');
  expect(screen.getByLabelText(/סיבה לשינוי/)).toHaveValue('בדיקה');
  await user.click(screen.getByRole('button',{name:'טעינה מחדש'}));
  expect(await screen.findByText('הקטגוריה מוחרגת מהתחזית.')).toBeVisible();
  expect(screen.getByLabelText('כלול בחישוב תחזית ההכנסות')).not.toBeChecked();
  expect(screen.getByRole('button',{name:'אישור ושמירה'})).toBeDisabled();
});

it('a complete historical month needs explicit owner confirmation and evidence',async()=>{
  getBudgetIncomeConfiguration.mockImplementation(async(ids,month)=>({data:{...response('snapshot',null).data,coverage:month ? {status:'unknown',zero_income:null} : null}}));
  saveBudgetIncomeConfiguration.mockResolvedValue({});
  render(<IncomeConfigurationDialog initialMonth="2024-01" onClose={()=>{}}/>);
  const user=userEvent.setup();
  await user.click(screen.getByRole('button',{name:'כיסוי היסטורי'}));
  await user.type(await screen.findByLabelText(/מקורות וחשבונות שנבדקו והבסיס לאישור/),'כל המקורות');
  expect(screen.getByRole('button',{name:'אישור ושמירה'})).toBeDisabled();
  await user.click(screen.getByLabelText(/בדקתי את כל החשבונות/));
  await user.click(screen.getByRole('button',{name:'אישור ושמירה'}));
  expect(saveBudgetIncomeConfiguration).toHaveBeenCalledWith([],'2024-01',expect.objectContaining({kind:'coverage',value:{status:'attested',confirmed:true},reason:'כל המקורות'}));
});
