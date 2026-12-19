import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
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
  },
}));

// Mock react-chartjs-2
jest.mock('react-chartjs-2', () => ({
  Doughnut: ({ data, options }) => (
    <div data-testid="pie-chart" data-cutout={options?.cutout}>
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
    const categoryGroup = await screen.findByRole('group', { name: 'Category' });
    expect(Array.from(categoryGroup.querySelectorAll('button'), (button) => button.textContent.trim()))
      .toEqual(['Transport', 'Housing', 'Food']);
    expect(screen.getByText('￥50')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Housing/ })).toBeInTheDocument();
    expect(screen.getByText('￥90')).toBeInTheDocument();
    const transportButton = screen.getByRole('button', { name: 'Transport' });
    fireEvent.click(transportButton);
    expect(transportButton).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByTestId('line-chart')).toHaveTextContent('Expected monthly amount');
    expect(screen.getByTestId('line-chart')).toHaveTextContent('Actual');
    expect(screen.getByTestId('line-chart')).toHaveTextContent('50');
    expect(screen.getByTestId('line-chart')).not.toHaveTextContent('Transport');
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

  it('shows only the selected category and allows switching it', async () => {
    localStorage.setItem('categoryTargets:recurring', JSON.stringify({ housing: 100 }));
    api.category.list.mockResolvedValue([
      { id: 'housing', nameEn: 'Housing', icon: '🏠' },
    ]);
    api.summary.categoryTrend.mockResolvedValue([
      { month: '2023-01', categoryDisplay: 'Food', categoryId: 'food', actualTotal: 60 },
    ]);

    render(
      <CategoryAnalysisPage
        selectedMonth="2023-01"
        selectedCurrency="JPY"
        exchangeRates={{}}
        locale="en"
        t={mockT}
      />
    );

    const housingButton = await screen.findByRole('button', { name: 'Housing' });
    expect(await screen.findByTestId('line-chart')).toHaveTextContent('Actual');
    fireEvent.click(housingButton);
    expect(housingButton).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Food' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('line-chart')).toHaveTextContent('100');
    expect(screen.getByTestId('line-chart')).not.toHaveTextContent('Housing');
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

    render(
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
    const categoryGroup = screen.getByRole('group', { name: 'Category' });
    expect(categoryGroup).toHaveTextContent('Food');
    expect(categoryGroup).not.toHaveTextContent('Salary');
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

    expect(await screen.findByText('2026年12月')).toBeInTheDocument();
  });
});
