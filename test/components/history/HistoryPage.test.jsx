import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import HistoryPage from '../../../src/components/history/HistoryPage.jsx';

const mockT = {
  historyTitle: 'History',
  historySubtext: 'Saved entries',
  historyEmpty: 'No history',
  historyDateColumn: 'Date',
  historyItemColumn: 'Item',
  historyAmountColumn: 'Amount',
  historyActionColumn: 'Action',
  historySourceColumn: 'Source',
  historyActionUpdate: 'Update',
  historyDetailsColumn: 'Details',
  historyManageColumn: 'Manage',
  historyDetailsButton: 'Details',
  historyHideDetailsButton: 'Hide',
  historyActionAdd: 'Add',
  historySourceDaily: 'Daily',
  historySourceMonthly: 'Monthly',
  historyDeleteButton: 'Delete',
  typeLabel: 'Type',
  typeFee: 'Expense',
  categoryLabel: 'Category',
  dateLabel: 'Entry date',
  noteLabel: 'Note',
  frequencyLabel: 'Frequency',
  frequencyMonthly: 'Monthly',
  frequencyAnnual: 'Annual',
  recurringStartMonthLabel: 'Start month',
  recurringEndMonthLabel: 'End month',
};

jest.mock('../../../src/lib/api', () => ({
  api: { history: { getAll: jest.fn().mockResolvedValue([]) } },
}));

describe('HistoryPage', () => {
  it('renders the page', () => {
    render(
      <HistoryPage
        selectedMonth="2023-01"
        selectedCurrency="JPY"
        exchangeRates={{}}
        t={mockT}
      />
    );
    expect(document.body).toBeInTheDocument();
  });

  it('shows amount in its own column and reveals other entry details on demand', () => {
    render(
      <HistoryPage
        historyRows={[{
          id: 1,
          action: 'add',
          source: 'daily',
          type: 'fee',
          title: 'Coffee',
          amount: 1250,
          entryDate: '2026-12-10',
          categoryId: 'food',
          categoryDisplay: 'Food',
          categoryIcon: '🍽️',
          note: 'With friends',
          loggedAt: '2026-12-10T12:30:00',
        }]}
        selectedCurrency="JPY"
        exchangeRates={{}}
        t={mockT}
      />
    );

    expect(screen.getByRole('columnheader', { name: 'Amount' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Coffee' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '￥1,250' })).toBeInTheDocument();
    expect(screen.getByText('12:30:00 UTC')).toBeInTheDocument();
    expect(screen.queryByText('With friends')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    const details = screen.getByRole('row', { name: /Food.*2026-12-10.*With friends/ });
    expect(within(details).getByText(/Food/)).toBeInTheDocument();
    expect(within(details).getByText('2026-12-10')).toBeInTheDocument();
    expect(within(details).getByText('With friends')).toBeInTheDocument();
  });

  it('shows updated records as an update with the current amount', () => {
    render(
      <HistoryPage
        historyRows={[{
          id: 2,
          action: 'update',
          source: 'monthly',
          type: 'fee',
          title: 'Rent',
          amount: 150000,
          entryDate: '2026-12-01',
          categoryId: 'housing',
          note: 'Updated rent',
          payloadJson: JSON.stringify({
            before: {
              type: 'fee',
              title: 'Rent',
              amount: 140000,
              categoryId: 'housing',
              note: 'Old rent',
              startMonth: '2026-01',
              endMonth: '',
              frequency: 'monthly',
            },
            after: {
              type: 'fee',
              title: 'Rent',
              amount: 150000,
              categoryId: 'housing',
              note: 'Updated rent',
              startMonth: '2026-01',
              endMonth: '',
              frequency: 'monthly',
            },
          }),
          loggedAt: '2026-12-12T10:00:00',
        }]}
        selectedCurrency="JPY"
        exchangeRates={{}}
        t={mockT}
      />
    );

    expect(screen.getByText('Update')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '￥140,000 ￥150,000' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    const details = screen.getByRole('row', { name: /Old rent/ });
    expect(within(details).getByText(/Old rent/)).toBeInTheDocument();
    expect(within(details).getAllByText(/Updated rent/)).toHaveLength(2);
    expect(within(details).getByText('Monthly')).toBeInTheDocument();
  });
});
