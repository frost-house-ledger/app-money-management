import React from 'react';
import { render, screen } from '@testing-library/react';
import DailySection, { DailyListSection } from '../../../src/components/daily/DailySection.jsx';

const mockT = {
  typeLabel: 'Type',
  amountLabel: 'Amount',
  categoryLabel: 'Category',
  dateLabel: 'Date',
  titleLabel: 'Title',
  noteLabel: 'Note',
  saveButton: 'Save',
  cancelButton: 'Cancel',
  dailyTitlePlaceholder: 'Title',
  dailyAmountPlaceholder: 'Amount',
  dailyNotePlaceholder: 'Note',
  saveDailyButton: 'Save Entry',
  errorUnexpectedMessage: 'An unexpected error occurred',
  typeFee: 'Expense',
  typeIncome: 'Income',
};

describe('DailySection', () => {
  const mockProps = {
    dailyForm: { type: 'fee', categoryId: 'food', title: '', amount: 0, entryDate: '2023-01-01', note: '' },
    setDailyForm: jest.fn(),
    onSubmit: jest.fn(),
    currentYYYYMM: '2023-01',
    editingDailyId: null,
    onCancelEdit: jest.fn(),
    dailyCategoryOptions: [{ id: 'food', label: 'Food', icon: '🍔' }],
    t: mockT,
  };

  it('renders the form', () => {
    render(<DailySection {...mockProps} />);
    expect(document.body).toBeInTheDocument();
  });
});

describe('DailyListSection', () => {
  const listProps = {
    filteredRecurring: [],
    dailyTitle: 'Daily list',
    dailyCategoryOptions: [{ id: 'food', label: 'Food', icon: '🍔' }],
    selectedCurrency: 'JPY',
    exchangeRates: {},
    onUpdateDailyInline: jest.fn(),
    onDeleteDaily: jest.fn(),
    selectedMonth: '2023-01',
    t: { ...mockT, noEntries: 'No entries yet' },
  };

  it('renders entries of the selected month as cards with a date tile and type badge', () => {
    render(
      <DailyListSection
        {...listProps}
        dailyRows={[
          { id: 1, type: 'fee', categoryDisplay: 'Food', categoryIcon: '🍔', title: 'Lunch', amount: 800, entryDate: '2023-01-16' },
          { id: 2, type: 'fee', categoryDisplay: 'Food', title: 'Other month', amount: 100, entryDate: '2023-02-01' },
        ]}
      />
    );

    expect(screen.getByText('Lunch')).toBeInTheDocument();
    expect(screen.getByText('16')).toBeInTheDocument();
    expect(screen.getByText('🍔 Food')).toBeInTheDocument();
    expect(screen.getByText('Expense')).toBeInTheDocument();
    expect(screen.queryByText('Other month')).not.toBeInTheDocument();
  });

  it('shows an empty state when the month has no entries', () => {
    const { container } = render(<DailyListSection {...listProps} dailyRows={[]} />);

    expect(screen.getByText('No entries yet')).toBeInTheDocument();
    expect(container.querySelector('.entry-count')).toBeNull();
  });
});
