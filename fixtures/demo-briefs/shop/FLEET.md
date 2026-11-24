---
summary: Let customers see and download their own orders
destination: Orders are viewable and downloadable from the shop
legs:
  - id: sign-in
    name: Sign-in and access
    state: done
    question: Can a customer prove who they are without a store visit?
    exit: Customers log in with a code sent to their phone
  - id: orders
    name: Order list
    state: open
    question: What does a customer see first when they open their orders?
    exit: The list shows every order, newest first
  - id: downloads
    name: PDF downloads
    state: open
    question: Which file formats do customers actually need?
    exit: A customer saves any invoice as a PDF in one click
  - id: polish
    name: Polish and launch
    state: open
    question: What would make a nervous first-time user give up?
    exit: Support has no open launch blockers
---

Demo brief with made-up legs.
