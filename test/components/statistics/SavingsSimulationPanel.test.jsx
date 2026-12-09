import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import SavingsSimulationPanel from '../../../src/components/statistics/SavingsSimulationPanel.jsx';

const mockT = {
  savingsSimTitle: 'Savings simulation',
  savingsSimSubtext: 'Projection intro',
  savingsSimBaselineTitle: 'Starting scenario',
  savingsSimBaselineHelp: 'Set your starting savings and expected monthly income and expenses.',
  savingsSimPerMonth: 'per month',
  savingsSimCurrentLabel: 'Current savings',
  savingsSimIncomeLabel: 'Expected monthly income',
  savingsSimExpenseLabel: 'Expected monthly expense',
  savingsSimMonthsLabel: 'Simulation period (months)',
  savingsSimIncomeChangesLabel: 'Income changes',
  savingsSimIncomeChangesHelp: 'Add changes',
  savingsSimChangeMonthLabel: 'Change month',
  savingsSimIncomeChangeAmountLabel: 'Monthly income after the change',
  savingsSimExpenseChangeAmountLabel: 'Monthly expense after the change',
  savingsSimIncomeChangeAfterLabel: 'Change {index}: starting month',
  savingsSimAddIncomeChange: 'Add income change',
  savingsSimRemoveIncomeChange: 'Remove',
  savingsSimAutoFill: 'Fill from actual avg',
  savingsSimColIncome: 'Income',
  savingsSimColExpense: 'Expense',
  savingsSimColMonthly: 'Monthly balance',
  savingsSimColSavings: 'Projected savings',
  savingsSimNoData: 'Enter values',
  actionsLabel: 'Actions',
};

describe('SavingsSimulationPanel', () => {
  it('renders the panel', () => {
    render(<SavingsSimulationPanel t={mockT} />);
    expect(document.body).toBeInTheDocument();
  });

  it('groups the starting assumptions and previews the monthly net', () => {
    render(
      <SavingsSimulationPanel
        annualRows={[]}
        selectedCurrency="JPY"
        exchangeRates={{}}
        t={mockT}
      />
    );

    expect(screen.getByRole('heading', { name: 'Starting scenario' })).toBeInTheDocument();
    expect(screen.queryByText('Change month')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Expected monthly income' }), { target: { value: '300000' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Expected monthly expense' }), { target: { value: '200000' } });

    expect(screen.getByText('￥100,000')).toBeInTheDocument();
    expect(screen.getByText('per month')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add income change' }));
    expect(screen.getByText('Change month')).toBeInTheDocument();
  });

  it('groups projected monthly balances and savings into year calendars', () => {
    render(
      <SavingsSimulationPanel
        annualRows={[]}
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en-US"
        t={mockT}
      />
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Current savings' }), { target: { value: '1000000' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Expected monthly income' }), { target: { value: '300000' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Expected monthly expense' }), { target: { value: '200000' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Simulation period (months)' }), { target: { value: '14' } });

    expect(screen.getByRole('region', { name: '2027' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '2028' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(14);
    expect(screen.getAllByText('Jan')).toHaveLength(2);
    expect(screen.getAllByText('Feb')).toHaveLength(2);
    expect(screen.getAllByText('￥100,000')).toHaveLength(15);
    expect(screen.getAllByText('￥300,000')).toHaveLength(15);
    expect(screen.getAllByText('￥200,000')).toHaveLength(15);
    expect(screen.getByText('￥1,100,000')).toBeInTheDocument();
    expect(screen.getByText('￥2,000,000')).toBeInTheDocument();
  });

  it('ignores a change month that falls after the projection period', () => {
    render(
      <SavingsSimulationPanel
        annualRows={[]}
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en-US"
        t={mockT}
      />
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Current savings' }), { target: { value: '100000' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Expected monthly income' }), { target: { value: '300' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Expected monthly expense' }), { target: { value: '100' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Simulation period (months)' }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add income change' }));

    const futureMonth = new Date();
    futureMonth.setMonth(futureMonth.getMonth() + 3);
    const futureMonthValue = `${futureMonth.getFullYear()}-${String(futureMonth.getMonth() + 1).padStart(2, '0')}`;
    fireEvent.change(screen.getByLabelText('Change 1: starting month'), { target: { value: futureMonthValue } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Monthly income after the change 1' }), { target: { value: '999' } });

    const monthCards = screen.getAllByRole('article');
    expect(within(monthCards[1]).getByText('￥300')).toBeInTheDocument();
    expect(within(monthCards[1]).getByText('￥100,400')).toBeInTheDocument();
  });
});
