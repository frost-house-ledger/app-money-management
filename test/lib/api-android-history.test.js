jest.mock('@capacitor-community/sqlite', () => ({
  CapacitorSQLite: {},
  SQLiteConnection: jest.fn(),
}));

jest.mock('@tauri-apps/plugin-sql', () => ({
  __esModule: true,
  default: { load: jest.fn() },
}));

import Database from '@tauri-apps/plugin-sql';
import { createAndroidApi } from '../../src/lib/api-android.js';

describe('update history logging', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
  });

  it('records before and after values for daily and monthly updates', async () => {
    const connection = {
      execute: jest.fn().mockResolvedValue({ rowsAffected: 1, lastInsertId: 1 }),
      select: jest.fn().mockResolvedValue([{
        type: 'fee',
        title: 'Lunch',
        amount: 1000,
        entryDate: '2026-12-10',
        categoryId: 'food',
        note: 'Before',
      }]),
    };
    Database.load.mockResolvedValue(connection);

    const api = createAndroidApi();
    await api.entry.update({
      id: 1,
      type: 'fee',
      title: 'Lunch',
      amount: 1200,
      entryDate: '2026-12-10',
      categoryId: 'food',
      note: 'Updated',
    });

    localStorage.setItem('android.recurring', JSON.stringify({
      items: [{
        id: 'r-1',
        type: 'fee',
        title: 'Rent',
        amount: 90000,
        categoryId: 'housing',
        frequency: 'monthly',
        startMonth: '2026-01',
        endMonth: null,
        note: 'Before',
      }],
    }));
    await api.recurring.update({
      id: 'r-1',
      type: 'fee',
      title: 'Rent',
      amount: 95000,
      categoryId: 'housing',
      frequency: 'monthly',
      startMonth: '2026-01',
      endMonth: null,
      note: 'Updated',
    });

    const historyWrites = connection.execute.mock.calls.filter(([statement]) =>
      statement.includes('INSERT INTO input_logs')
    );
    expect(historyWrites).toHaveLength(2);
    expect(JSON.parse(historyWrites[0][1][6])).toMatchObject({
      before: { amount: 1000, note: 'Before' },
      after: { amount: 1200, note: 'Updated' },
    });
    expect(JSON.parse(historyWrites[1][1][6])).toMatchObject({
      before: { amount: 90000, note: 'Before' },
      after: { amount: 95000, note: 'Updated' },
    });
  });
});
