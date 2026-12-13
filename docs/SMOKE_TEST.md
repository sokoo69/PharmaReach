# Smoke test

About 20 minutes, after each release. Use a test installation with demo data (`npm run demo:seed`), or on
the live system only the parts marked **live**. One computer and one phone.

Stop the release if a step in bold fails.

## System

- [ ] **live: The sign-in page opens over HTTPS, in Bangla and in English.**
- [ ] **live: Super admin → Health: database, Redis and worker are fine, no new errors.**
- [ ] live: `curl -sI https://<address>/login` shows `content-security-policy` and
      `strict-transport-security`.
- [ ] live: The browser console shows no red errors on the dashboard.

## Sign-in

- [ ] **`admin` signs in with email and password.**
- [ ] Six wrong passwords in a row are refused with a "too many attempts" message.
- [ ] Turn on two-factor sign-in, sign out, and sign in with a code. Turn it off again.
- [ ] `mpo` signs in on the phone. The same account on the computer has to wait for approval, and is
      listed under Devices.

## MPO, on the phone (`mpo`)

- [ ] Install the app from the browser menu and open it from the home screen.
- [ ] **Check in at a doctor. The distance is shown. Far from the chamber, the visit is marked not valid.**
- [ ] Write the visit report with a product and one sample, then check out. The sample stock is one lower.
- [ ] Ask for more samples than in stock: refused.
- [ ] **Turn on flight mode. Check in at another doctor and take a pharmacy order. Turn flight mode off:
      both are sent, each only once.**
- [ ] Another territory's doctors cannot be found.

## Manager (`am.south`, then `nsm`)

- [ ] **The live view shows the visit made just now, without reloading, and the map has tiles.**
- [ ] Approve a tour plan. The MPO gets a notification.
- [ ] Reject an expense without a comment: refused. With a comment: works.
- [ ] `nsm`: open the call-average report and change the dates.
- [ ] Download the orders as Excel and one report as PDF. Bangla text in the PDF is readable.

## Order to delivery

- [ ] **`depot.dhaka`: approve the order from the phone, dispatch it to a distributor. The stock goes down.**
- [ ] `distributor`: the order is in the portal. Confirm the delivery.
- [ ] `accounts`: the pharmacy's due went up by the order's total. Record a payment: it goes down.

## Office (`admin`)

- [ ] Import doctors from a CSV file with one wrong row: the wrong row is listed, the others are imported.
- [ ] Move an MPO to another territory from today: the old assignment has an end date and stays in the
      history.
- [ ] The audit log shows the steps above, with who and when.

## Companies apart

- [ ] **Super admin creates a second company. Its admin sees no doctors, orders or users of the demo
      company.**
- [ ] Copy the address of a demo doctor or order and open it as the second company's admin: not found.

## Result

Date, version (`git rev-parse --short HEAD`), tester, failed steps.
