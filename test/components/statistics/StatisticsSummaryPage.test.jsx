import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import StatisticsSummaryPage from '../../../src/components/statistics/StatisticsSummaryPage.jsx';

const mockRange = jest.fn();
const mockEntryList = jest.fn();
const mockRecurringList = jest.fn();
const mockT = {
  actionRetry: 'Retry', errorLoadFailed: 'Failed to load statistics.', loadingLabel: 'Loading...',
  monthLabel: 'Month', summaryIncome: 'Income', summaryFee: 'Expense', summaryBalance: 'Balance',
  monthShortLabel: 'Month', actualIncomeTableLabel: 'Act. income', actualExpenseTableLabel: 'Act. expense',
  expectedExpenseTableLabel: 'Est. expense', cumulativeTableLabel: 'Cum.',
  expectedExpenseSourceHelp: 'Expected expenses are based on Analysis tab estimates.',
  actualIncomeLabel: 'Actual income', actualExpenseLabel: 'Actual expenses',
  expectedExpenseLabel: 'Expected expenses', actualBalanceLabel: 'Actual balance',
  expectedBalanceLabel: 'Expected balance',
  monthComparisonLabel: 'Change', cumulativeLabel: 'Cumulative', saveLabel: 'Save balance',
  savingsSimButtonLabel: 'Simulation',
  monthlyCashFlowCalendarTitle: 'Monthly cash flow',
  monthlyCashFlowCalendarHelp: 'Select a date to view its spending, investments, and income.',
  calendarLegendTitle: 'Calendar legend',
  calendarIncludesRecurring: 'Includes monthly recurring items',
  calendarBalanceNeedsBaseline: 'Set a balance baseline in this year to show daily balances.',
  calendarPreviousMonth: 'Previous month',
  calendarNextMonth: 'Next month',
  spendingAndInvestmentLabel: 'Spending + investment',
  incomeSummaryLabel: 'Income',
  typeInvestment: 'Investment',
};

jest.mock('../../../src/lib/api', () => ({
  api: {
    summary: { range: (...args) => mockRange(...args) },
    entry: { list: (...args) => mockEntryList(...args) },
    recurring: { list: (...args) => mockRecurringList(...args) },
  },
}));

describe('StatisticsSummaryPage', () => {
  it('renders the page', async () => {
    render(
      <StatisticsSummaryPage
            selectedMonth="2023-04"
        selectedCurrency="JPY"
        exchangeRates={{}}
        t={mockT}
      />
    );
    expect(document.body).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Monthly cash flow' })).toBeInTheDocument();
    });

  beforeEach(() => {
    mockRange.mockReset().mockResolvedValue([]);
    mockEntryList.mockReset().mockResolvedValue([]);
    mockRecurringList.mockReset().mockResolvedValue([]);
    localStorage.clear();
  });

  it('loads the selected year', async () => {
    mockRange.mockResolvedValue([{ month: '2023-04', income: 100, fee: 25, balance: 75 }]);
    render(<StatisticsSummaryPage selectedMonth="2023-04" selectedCurrency="JPY" exchangeRates={{}} t={mockT} />);
    await waitFor(() => expect(mockRange).toHaveBeenCalledWith({ fromMonth: '2023-01', toMonth: '2023-12' }));
    expect(await screen.findByRole('heading', { name: 'Monthly cash flow' })).toBeInTheDocument();
  });

  it('uses concise labels for the monthly summary table headers', async () => {
    mockRange.mockResolvedValue([{ month: '2023-04', income: 100, fee: 25, balance: 75 }]);
    render(<StatisticsSummaryPage selectedMonth="2023-04" selectedCurrency="JPY" exchangeRates={{}} t={mockT} />);

    expect(await screen.findByRole('columnheader', { name: 'Act. income' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Act. expense' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Est. expense' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Act. balance' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Est. balance' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Cum.' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(5);
    expect(await screen.findByText('Expected expenses are based on Analysis tab estimates.')).toBeInTheDocument();
  });

  it('shows actual and expected monthly values separately', async () => {
    localStorage.setItem('categoryTargets:2023-04', JSON.stringify({ housing: 7000 }));
    mockRange.mockResolvedValue([{ month: '2023-04', income: 10000, fee: 5000, balance: 5000 }]);
    mockRecurringList.mockResolvedValue([
      { id: 'salary', type: 'income', amount: 200000, startMonth: '2023-01', frequency: 'monthly' },
    ]);
    mockEntryList.mockImplementation(({ month }) => Promise.resolve(
      month === '2023-04'
        ? [
            { entryDate: '2023-04-03', type: 'income', amount: 10000 },
            { entryDate: '2023-04-04', type: 'fee', amount: 4000 },
          ]
        : []
    ));

    render(<StatisticsSummaryPage selectedMonth="2023-04" selectedCurrency="JPY" exchangeRates={{}} t={mockT} />);

    expect(await screen.findByText('￥210,000')).toBeInTheDocument();
    expect(screen.getByText('￥4,000')).toBeInTheDocument();
    expect(screen.getByText('￥7,000')).toBeInTheDocument();
  });

  it('shows an error and retries after a failed request', async () => {
    mockRange.mockRejectedValueOnce(new Error('network failure')).mockResolvedValueOnce([]);
    render(<StatisticsSummaryPage selectedMonth="2023-04" selectedCurrency="JPY" exchangeRates={{}} t={mockT} />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(mockRange).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('heading', { name: 'Monthly cash flow' })).toBeInTheDocument();
  });

  it('updates saved balance formatting when currency changes', async () => {
    localStorage.setItem('analysis:currentBalance', '1000');
    mockRange.mockResolvedValue([]);
    const { rerender } = render(<StatisticsSummaryPage selectedMonth="2023-04" selectedCurrency="JPY" exchangeRates={{}} t={mockT} />);
    const savedValue = await screen.findByText(/Saved value:/);
    expect(await screen.findByRole('heading', { name: 'Monthly cash flow' })).toBeInTheDocument();
    const jpyText = savedValue.textContent;
    rerender(<StatisticsSummaryPage selectedMonth="2023-04" selectedCurrency="USD" exchangeRates={{ USD: 0.01 }} t={mockT} />);
    await waitFor(() => expect(screen.getByText(/Saved value:/).textContent).not.toBe(jpyText));
  });

  it('shows daily income, expenses, and investments in the selected month calendar', async () => {
    mockEntryList.mockImplementation(({ month }) => Promise.resolve(
      month === '2023-01'
        ? [{ id: 'january-income', entryDate: '2023-01-15', type: 'income', amount: 10000 }]
        : month === '2023-02'
          ? [{ id: 'february-expense', entryDate: '2023-02-20', type: 'fee', amount: 3000 }]
          : month === '2023-04'
        ? [
            { id: 'expense', entryDate: '2023-04-05', type: 'fee', amount: 2000 },
            { id: 'investment', entryDate: '2023-04-05', type: 'investment', amount: 1000 },
            { id: 'income', entryDate: '2023-04-05', type: 'income', amount: 5000 },
          ]
        : []
    ));
    mockRecurringList.mockResolvedValue([
      { id: 'monthly', type: 'fee', amount: 1200, startMonth: '2023-01', frequency: 'monthly' },
    ]);

    render(
      <StatisticsSummaryPage
        selectedMonth="2023-04"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en-US"
        currentBalance="100000"
        currentBalanceDate="2023-01-01"
        t={mockT}
      />
    );

    const calendarDay = await screen.findByRole('button', { name: /2023-04-05/ });
    expect(screen.getByRole('button', { name: /2023-04-30/ })).toBeInTheDocument();
    expect(calendarDay).toHaveAttribute('aria-label', expect.stringContaining('Balance: ￥106,400'));

    fireEvent.click(calendarDay);

    expect(screen.getByText('￥2,000')).toBeInTheDocument();
    expect(screen.getByText('￥1,000')).toBeInTheDocument();
    expect(screen.getByText('￥5,000')).toBeInTheDocument();
    expect(screen.getByText('￥106,400')).toBeInTheDocument();
    expect(mockEntryList).toHaveBeenCalledWith({ month: '2023-04' });
  });

  it('lets the calendar change the globally selected month', async () => {
    const setSelectedMonth = jest.fn();
    render(
      <StatisticsSummaryPage
        selectedMonth="2023-04"
        setSelectedMonth={setSelectedMonth}
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en-US"
        t={mockT}
      />
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Next month' }));

    expect(setSelectedMonth).toHaveBeenCalledWith('2023-05');
  });
});
