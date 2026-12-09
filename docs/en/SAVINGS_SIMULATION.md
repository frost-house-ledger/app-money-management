# Savings simulation

Open **Savings simulation** from Statistics to project future savings from a starting balance and expected monthly income and expenses. Values are used only for the projection; the simulation does not create transactions or change your actual balance.

![Savings simulation inputs and projected savings in a month-by-month calendar](screenshots/savings-simulation-demo-en.png)

## Inputs

| Input | Description |
| --- | --- |
| Current savings | Starting savings balance for the projection |
| Expected monthly income | Baseline income for each month |
| Expected monthly expense | Baseline expenses for each month |
| Simulation period | Number of months to project, from 1 to 120 |
| Income changes | Optional monthly income and/or expense changes that take effect from a selected month |

When available, **Fill from actual avg** fills the income and expense inputs with averages from the monthly data loaded for Statistics. You can edit those values afterward.

## Month calendar and calculation

Results are grouped by year in a month-by-month calendar. Each month card shows income, expenses, the monthly balance, and projected end-of-month savings. Longer projections are split into year groups to make changes over time easier to scan.

The projection uses a simple monthly calculation:

```text
Monthly balance = monthly income - monthly expense
Projected savings at month end = previous projected savings + monthly balance
```

The first projected month is the month after the current month. For example, with current savings of `￥1,850,000`, monthly income of `￥328,000`, and monthly expenses of `￥184,230`, the baseline monthly balance is `￥143,770`, making the first projected month-end savings `￥1,993,770`.

In the example, income changes to `￥350,000` and expenses to `￥195,000` starting in `2027-07`. The monthly balance from that month onward becomes `￥155,000`. If either field in a change is left blank, that value remains unchanged from the previous period.

## Limitations

- This is a simple projection based on the values you enter. It does not import transactions or save projected balances.
- Interest, investment returns, taxes, inflation, and irregular income or expenses are not included.
- A change month is applied within the projection period. Changes after the selected period do not affect the results.
- Results are estimates, not a guarantee of future savings. Use the inputs to compare possible scenarios.
