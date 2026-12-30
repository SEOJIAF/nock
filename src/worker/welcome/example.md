# Orders screen

An example, with made-up numbers. The screen a shop owner opens first in the morning. It answers one question: **who still owes me money?**

![The list of orders: a menu on the left, a table with customers, states and totals on the right](ORDERS "The list of orders"){#orders frame}

Late orders [stand out in red](#orders@83,35 "Late ones"), so they are the first thing people see. The [New order button](#orders@84,4,13,7){color=blue} keeps its place on every screen.

## What we measured

Shops that saw late orders first were paid sooner. [April](#paid@Apr/After "Three times faster"){color=green} was the first full month with the new list.

```chart {#paid type=bar title="Days until an order is paid"}
Month, Before, After
Jan, 21, 19
Feb, 22, 17
Mar, 20, 12
Apr, 24, 8
```

## How an order moves

```mermaid {#flow}
flowchart LR
  new[New order] --> sent[Sent] --> paid[Paid]
  sent --> late[Late] --> remind[Reminder] --> paid
```

The [reminder](#flow@Reminder "By email"){color=violet} is the only step nobody has to do by hand.

> [!DECISION]
> Reminders go out after two days, never on a weekend.

> [!QUESTION]
> Should the shop owner read the reminder before it is sent?

## Done when

- [x] Late orders are red
- [ ] The reminder text is written
- [ ] It works on a phone
