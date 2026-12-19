import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import CategoryAnalysisPage from '../../../src/components/analysis/CategoryAnalysisPage.jsx';

// Mock the api module
jest.mock('../../../src/lib/api', () => ({
  api: {
    summary: {
      categoryBreakdown: jest.fn(),
      categoryTrend: jest.fn(),
    },
    category: {
      list: jest.fn(),
    },
    targets: {
      get: jest.fn(),
      save: jest.fn(),
    },
    entry: {
      list: jest.fn(),
    },
    recurring: {
      list: jest.fn(),
    },
  },
}));

// Mock react-chartjs-2
jest.mock('react-chartjs-2', () => ({
  Doughnut: ({ data, options }) => (
    <div
      data-testid="pie-chart"
      data-cutout={options?.cutout}
      onClick={(event) => options?.onClick?.(event, [{ index: 1 }])}
    >
      {JSON.stringify(data?.datasets?.[0]?.data)}
    </div>
  ),
  Line: ({ data }) => <div data-testid="line-chart">{JSON.stringify(data?.datasets?.map((dataset) => ({ label: dataset.label, data: dataset.data })))}</div>,
}));

// Mock chart.js
jest.mock('chart.js', () => ({
  Chart: { register: jest.fn() },
  CategoryScale: {},
  LinearScale: {},
  BarElement: {},
  LineController: {},
  LineElement: {},
  PointElement: {},
  Tooltip: {},
  Legend: {},
}));

const { api } = require('../../../src/lib/api');
const mockT = (key) => key;

describe('CategoryAnalysisPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    api.summary.categoryBreakdown.mockResolvedValue([]);
    api.summary.categoryTrend.mockResolvedValue([]);
    api.category.list.mockResolvedValue([]);
    api.targets.get.mockResolvedValue([]);
    api.entry.list.mockResolvedValue([]);
    api.recurring.list.mockResolvedValue([]);
  });

  it('renders the page', async () => {
    render(
      <CategoryAnalysisPage
        selectedMonth="2023-01"
        range={{ fromMonth: '2023-01', toMonth: '2023-01' }}
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    // Component should render without error
    expect(await screen.findByText('Select a category to show its trend.')).toBeInTheDocument();
  });

  it('fetches and displays category breakdown data', async () => {
    const breakdownData = [
      { categoryDisplay: 'Food', categoryIcon: '🍔', total: 100, categoryId: 'food' },
    ];
    api.summary.categoryBreakdown.mockResolvedValue(breakdownData);
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-01', categoryDisplay: 'Food', categoryId: 'food', actualTotal: 100 },
    ]);

    render(
      <CategoryAnalysisPage
        selectedMonth="2023-01"
        range={{ fromMonth: '2023-01', toMonth: '2023-01' }}
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findByTestId('line-chart')).toBeInTheDocument();
    expect(api.summary.categoryBreakdown).toHaveBeenCalled();
  });

  it('compares actual category spending with its monthly estimate', async () => {
    localStorage.setItem('categoryTargets:2023-01', JSON.stringify({ food: 80, transport: 50 }));
    localStorage.setItem('categoryTargets:recurring', JSON.stringify({ housing: 90 }));
    api.category.list.mockResolvedValue([
      { id: 'transport', nameEn: 'Transport', icon: '🚇' },
      { id: 'housing', nameEn: 'Housing', icon: '🏠' },
    ]);
    api.summary.categoryBreakdown.mockResolvedValue([
      { categoryDisplay: 'Food', categoryIcon: '🍔', total: 100, actualTotal: 60, categoryId: 'food' },
    ]);
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-01', categoryDisplay: 'Food', categoryId: 'food', total: 100, actualTotal: 60 },
    ]);

    render(
      <CategoryAnalysisPage
        selectedMonth="2023-01"
        range={{ fromMonth: '2023-01', toMonth: '2023-01' }}
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findAllByText('￥100')).toHaveLength(3);
    expect(screen.getByText('￥80')).toBeInTheDocument();
    expect(screen.getByText('￥50')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Housing/ })).toBeInTheDocument();
    expect(screen.getByText('￥90')).toBeInTheDocument();
    expect(await screen.findByTestId('line-chart')).toHaveTextContent('Expected monthly amount');
    expect(screen.getByTestId('line-chart')).toHaveTextContent('Actual');
    expect(screen.getByTestId('line-chart')).toHaveTextContent('50');
  });

  it('renders charts', async () => {
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-01', categoryDisplay: 'Food', categoryId: 'food', actualTotal: 100 },
    ]);

    render(
      <CategoryAnalysisPage
        selectedMonth="2023-01"
        range={{ fromMonth: '2023-01', toMonth: '2023-01' }}
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findByTestId('line-chart')).toBeInTheDocument();
  });

  it('updates the other charts when a pie slice is clicked', async () => {
    localStorage.setItem('categoryTargets:recurring', JSON.stringify({ housing: 100 }));
    api.category.list.mockResolvedValue([
      { id: 'housing', nameEn: 'Housing', icon: '🏠' },
    ]);
    api.summary.categoryBreakdown.mockResolvedValue([
      { categoryDisplay: 'Food', categoryIcon: '🍔', total: 60, actualTotal: 60, categoryId: 'food' },
      { categoryDisplay: 'Housing', categoryIcon: '🏠', total: 40, actualTotal: 40, categoryId: 'housing' },
    ]);
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-01', categoryDisplay: 'Food', categoryId: 'food', actualTotal: 60 },
    ]);
    api.entry.list.mockResolvedValue([
      { type: 'fee', title: 'Groceries', amount: 60, categoryId: 'food' },
      { type: 'fee', title: 'Rent', amount: 40, categoryId: 'housing' },
    ]);

    const { container } = render(
      <CategoryAnalysisPage
        selectedMonth="2023-01"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findByTestId('line-chart')).toHaveTextContent('Actual');
    await screen.findByRole('button', { name: /Housing/ });
    const pieCategoryList = container.querySelector('.analysis-category-share-list');
    fireEvent.click(screen.getByTestId('pie-chart'));
    const housingButton = within(pieCategoryList).getByRole('button', { name: /Housing/ });
    expect(housingButton).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('img', { name: 'Rent: ￥40' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Groceries: ￥60' })).not.toBeInTheDocument();
    expect(screen.getByTestId('line-chart')).toHaveTextContent('100');
    expect(container.querySelector('.analysis-trend-category-panel')).not.toBeInTheDocument();
  });

  it('omits the salary category from the analysis table and chart selector', async () => {
    api.category.list.mockResolvedValue([
      { id: 'salary', nameEn: 'Salary', icon: '💼' },
      { id: 'food', nameEn: 'Food', icon: '🍔' },
    ]);
    api.summary.categoryBreakdown.mockResolvedValue([
      { categoryDisplay: 'Salary', categoryIcon: '💼', total: 500000, categoryId: 'salary' },
      { categoryDisplay: 'Food', categoryIcon: '🍔', total: 30000, categoryId: 'food' },
    ]);
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-01', categoryDisplay: 'Salary', categoryId: 'salary', actualTotal: 500000 },
      { month: '2023-01', categoryDisplay: 'Food', categoryId: 'food', actualTotal: 30000 },
    ]);

    const { container } = render(
      <CategoryAnalysisPage
        selectedMonth="2023-01"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findByRole('row', { name: /Food/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Salary/ })).not.toBeInTheDocument();
    const pieCategoryList = container.querySelector('.analysis-category-share-list');
    expect(within(pieCategoryList).getByRole('button', { name: /Food/ })).toBeInTheDocument();
    expect(within(pieCategoryList).queryByRole('button', { name: /Salary/ })).not.toBeInTheDocument();
  });

  it('deduplicates equivalent Other categories and shows the registered icon', async () => {
    api.category.list.mockResolvedValue([
      { id: 'other', nameEn: 'Other', icon: '📦' },
      { id: 'others', nameEn: 'Other', icon: '📦' },
    ]);
    api.summary.categoryBreakdown.mockResolvedValue([
      { categoryDisplay: 'Other', categoryIcon: '📦', categoryId: 'other', total: 25, actualTotal: 25 },
      { categoryDisplay: 'Other', categoryIcon: '📦', categoryId: 'others', total: 15, actualTotal: 15 },
    ]);
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-01', categoryDisplay: 'Other', categoryId: 'other', total: 25, actualTotal: 25 },
      { month: '2023-01', categoryDisplay: 'Other', categoryId: 'others', total: 15, actualTotal: 15 },
    ]);

    const { container } = render(
      <CategoryAnalysisPage
        selectedMonth="2023-01"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findAllByRole('row', { name: /Other/ })).toHaveLength(1);
    const pieCategoryList = container.querySelector('.analysis-category-share-list');
    expect(pieCategoryList.querySelectorAll('button')).toHaveLength(1);
    expect(within(pieCategoryList).getByRole('button', { name: /Other/ })).toHaveTextContent('📦');
    expect(screen.getByTestId('line-chart')).toHaveTextContent('40');
  });

  it('shows the selected month share using daily payments and recurring expenses', async () => {
    api.summary.categoryBreakdown.mockResolvedValue([
      { categoryDisplay: 'Food', categoryIcon: '🍔', total: 100, actualTotal: 60, categoryId: 'food' },
      { categoryDisplay: 'Transport', categoryIcon: '🚇', total: 40, actualTotal: 40, categoryId: 'transport' },
    ]);

    render(
      <CategoryAnalysisPage
        selectedMonth="2023-04"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findByTestId('pie-chart')).toHaveTextContent('[100,40]');
    expect(screen.getByTestId('pie-chart')).toHaveAttribute('data-cutout', '66%');
    const pieContainer = screen.getByTestId('pie-chart').closest('.analysis-category-pie');
    const pieSliceLabels = pieContainer.querySelectorAll('.analysis-category-pie-label');
    expect(Array.from(pieSliceLabels, (label) => label.textContent.replace(/\s+/g, ' ').trim()))
      .toEqual(['Food: 71.4%', 'Transport: 28.6%']);
    expect(await screen.findByTestId('pie-total')).toHaveTextContent('￥140');
    expect(screen.getByText('71.4%')).toBeInTheDocument();
    expect(screen.getByText('28.6%')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: /2023-04/ })).toHaveLength(2);
  });

  it('shows item-level horizontal bars for the selected category and month', async () => {
    api.category.list.mockResolvedValue([
      { id: 'food', nameEn: 'Food', icon: '🍔' },
      { id: 'housing', nameEn: 'Housing', icon: '🏠' },
    ]);
    api.summary.categoryBreakdown.mockResolvedValue([
      { categoryDisplay: 'Food', categoryIcon: '🍔', total: 1000, actualTotal: 500, categoryId: 'food' },
    ]);
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-04', categoryDisplay: 'Food', categoryId: 'food', total: 1000, actualTotal: 500 },
    ]);
    api.entry.list.mockResolvedValue([
      { type: 'fee', title: 'Market', amount: 800, categoryId: 'food', entryDate: '2023-04-04' },
      { type: 'fee', title: 'Bakery', amount: 300, categoryId: 'food', entryDate: '2023-04-12' },
      { type: 'fee', title: 'Rent', amount: 90000, categoryId: 'housing', entryDate: '2023-04-01' },
    ]);
    api.recurring.list.mockResolvedValue([
      { type: 'fee', title: 'Meal kit', amount: 5000, categoryId: 'food', startMonth: '2023-01', frequency: 'monthly' },
      { type: 'fee', title: 'Old rent', amount: 80000, categoryId: 'housing', startMonth: '2023-01', endMonth: '2023-03' },
    ]);

    render(
      <CategoryAnalysisPage
        selectedMonth="2023-04"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findByRole('heading', { name: 'Payments by item' })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'Market: ￥800' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Bakery: ￥300' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Meal kit: ￥5,000' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Rent: ￥90,000' })).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Old rent: ￥80,000' })).not.toBeInTheDocument();
    expect(api.entry.list).toHaveBeenCalledWith({ month: '2023-04' });
  });

  it('selects the same category in the other charts when a pie category is clicked', async () => {
    api.category.list.mockResolvedValue([
      { id: 'food', nameEn: 'Food', icon: '🍔' },
      { id: 'housing', nameEn: 'Housing', icon: '🏠' },
    ]);
    api.summary.categoryBreakdown.mockResolvedValue([
      { categoryDisplay: 'Food', categoryIcon: '🍔', total: 1000, actualTotal: 1000, categoryId: 'food' },
      { categoryDisplay: 'Housing', categoryIcon: '🏠', total: 900, actualTotal: 900, categoryId: 'housing' },
    ]);
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-04', categoryDisplay: 'Food', categoryId: 'food', actualTotal: 1000 },
      { month: '2023-04', categoryDisplay: 'Housing', categoryId: 'housing', actualTotal: 900 },
    ]);
    api.entry.list.mockResolvedValue([
      { type: 'fee', title: 'Groceries', amount: 1000, categoryId: 'food' },
      { type: 'fee', title: 'Rent', amount: 900, categoryId: 'housing' },
    ]);

    const { container } = render(
      <CategoryAnalysisPage
        selectedMonth="2023-04"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findByRole('img', { name: 'Groceries: ￥1,000' })).toBeInTheDocument();
    const categoryShareList = container.querySelector('.analysis-category-share-list');
    const housingButton = within(categoryShareList).getByRole('button', { name: /Housing/ });
    fireEvent.click(housingButton);

    expect(housingButton).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('img', { name: 'Rent: ￥900' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Groceries: ￥1,000' })).not.toBeInTheDocument();
  });

  it('uses the empty left area for callouts connected to slices that cannot fit labels', async () => {
    api.summary.categoryBreakdown.mockResolvedValue([
      { categoryDisplay: 'Food', categoryIcon: '🍔', total: 950, actualTotal: 950, categoryId: 'food' },
      { categoryDisplay: 'Housing', categoryIcon: '🏠', total: 50, actualTotal: 50, categoryId: 'housing' },
    ]);

    render(
      <CategoryAnalysisPage
        selectedMonth="2023-04"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    const pie = await screen.findByTestId('pie-chart');
    const chart = pie.closest('.analysis-category-pie');
    expect(chart.querySelector('.analysis-category-pie-label--inside')).toHaveTextContent('Food: 95.0%');
    expect(chart.querySelector('.analysis-category-pie-label--callout')).toHaveTextContent('Housing: 5.0%');
    expect(chart.querySelectorAll('.analysis-category-pie-connectors polyline')).toHaveLength(1);
  });

  it('lets the pie chart month change without changing the annual trend graph', async () => {
    api.summary.categoryBreakdown.mockImplementation(({ month }) => Promise.resolve([
      {
        categoryDisplay: month === '2023-05' ? 'Transport' : 'Food',
        categoryIcon: month === '2023-05' ? '🚇' : '🍔',
        categoryId: month === '2023-05' ? 'transport' : 'food',
        total: month === '2023-05' ? 200 : 100,
        actualTotal: month === '2023-05' ? 200 : 100,
      },
    ]));
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-04', categoryDisplay: 'Food', categoryId: 'food', actualTotal: 100 },
    ]);

    render(
      <CategoryAnalysisPage
        selectedMonth="2023-04"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    const nextMonthButton = await screen.findByRole('button', { name: 'Next month' });
    expect(await screen.findByTestId('pie-chart')).toHaveTextContent('[100]');
    expect(screen.getByTestId('pie-total')).toHaveTextContent('￥100');
    fireEvent.click(nextMonthButton);

    expect(await screen.findByTestId('pie-chart')).toHaveTextContent('[200]');
    expect(await screen.findByTestId('pie-total')).toHaveTextContent('￥200');
    expect(screen.getByRole('heading', { name: /2023-05/ })).toBeInTheDocument();
    expect(api.summary.categoryTrend).toHaveBeenCalledTimes(1);
    expect(api.summary.categoryBreakdown).toHaveBeenCalledWith({ month: '2023-05', locale: 'en' });
    expect(api.entry.list).toHaveBeenCalledWith({ month: '2023-05' });
  });

  it('changes the item breakdown and category share together', async () => {
    api.category.list.mockResolvedValue([
      { id: 'food', nameEn: 'Food', icon: '🍔' },
    ]);
    api.summary.categoryBreakdown.mockImplementation(({ month }) => Promise.resolve([
      {
        categoryDisplay: month === '2023-05' ? 'Transport' : 'Food',
        categoryIcon: month === '2023-05' ? '🚇' : '🍔',
        total: month === '2023-05' ? 200 : 100,
        actualTotal: month === '2023-05' ? 200 : 100,
        categoryId: month === '2023-05' ? 'transport' : 'food',
      },
    ]));
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-04', categoryDisplay: 'Food', categoryId: 'food', actualTotal: 100 },
    ]);
    api.entry.list.mockImplementation(({ month }) => Promise.resolve([
      { type: 'fee', title: month === '2023-05' ? 'May item' : 'April item', amount: 100, categoryId: 'food' },
    ]));

    render(
      <CategoryAnalysisPage
        selectedMonth="2023-04"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    expect(await screen.findByRole('img', { name: 'April item: ￥100' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));

    expect(await screen.findByRole('img', { name: 'May item: ￥100' })).toBeInTheDocument();
    expect(screen.getByTestId('pie-chart')).toHaveTextContent('[200]');
    expect(screen.getByTestId('pie-total')).toHaveTextContent('￥200');
    expect(api.entry.list).toHaveBeenLastCalledWith({ month: '2023-05' });
    expect(api.summary.categoryBreakdown).toHaveBeenCalledWith({ month: '2023-05', locale: 'en' });
  });

  it('formats the pie month label in Japanese for the jp locale', async () => {
    render(
      <CategoryAnalysisPage
        selectedMonth="2026-12"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="jp"
        t={mockT}
      />
    );

    expect(await screen.findAllByText('2026年12月')).toHaveLength(1);
  });
});
