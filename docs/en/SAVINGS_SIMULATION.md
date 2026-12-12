# Savings simulation

Use **Savings simulation** from Statistics to project future savings from your current balance and expected monthly income and expenses. The values are used only for the projection; they do not affect transactions or your actual balance.

![Savings simulation inputs and projected savings in a month-by-month calendar](screenshots/savings-simulation-demo-en.png)

## Set up a projection

1. Enter the amount in **Current savings** to use as the starting balance.
2. Enter **Expected monthly income** and **Expected monthly expense**. The monthly balance (income minus expenses) is shown as you enter the values.
3. Set the **Simulation period** in months. It defaults to 24 months and accepts values from 1 to 120.
4. If income or expenses will change during the projection, add a row under **Income and expense changes** and enter the month and new amounts.

When monthly data is loaded in Statistics, **Fill from actual avg** can fill the monthly income and expense fields with their averages. You can edit the values afterward.

## Set changes over time

Choose a change month in `YYYY-MM` format and enter the new monthly income and/or expense. If either amount is left blank, that amount stays at its previous value. Add as many change rows as needed.

If a change month is before the first projected month, the change applies from the first projected month. Changes dated after the simulation period do not affect the results.

## Read the results

Results appear in a month-by-month calendar grouped by year. Each month card shows **income, expenses, monthly balance, and projected savings at month end**. The projection starts in the month after the current month.

The calculation is:

```text
Monthly balance = monthly income - monthly expenses
Projected savings at month end = previous projected savings + monthly balance
```

### Example

Suppose current savings are `￥1,850,000`, monthly income is `￥328,000`, and monthly expenses are `￥184,230`. If income changes to `￥350,000` and expenses to `￥195,000` from month 2, the projection is:

| Month | Income | Expenses | Monthly balance | Projected savings at month end |
| --- | ---: | ---: | ---: | ---: |
| Month 1 | ￥328,000 | ￥184,230 | ￥143,770 | ￥1,993,770 |
| Month 2 (after change) | ￥350,000 | ￥195,000 | ￥155,000 | ￥2,148,770 |
| Month 3 | ￥350,000 | ￥195,000 | ￥155,000 | ￥2,303,770 |

Without change rows, the baseline monthly income and expenses apply to every projected month.

## Limitations

- This is an estimate based on your inputs. It does not create or change transactions, and it does not save the projection or its inputs.
- Interest, investment returns, taxes, inflation, and irregular income or expenses are not included.
- Results are not a guarantee of future savings. If you compare scenarios, record each set of inputs separately.
