import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { firstFitPublic, firstFitReassuranceVisible } from "@/lib/first-fit-promise";
import "./support.css";

export const metadata: Metadata = { title: "Support & FAQ | Ignyte Active", description: "Find answers about Ignyte Active sizing, product care, orders, payment, shipping and returns, or contact our support team.", alternates: { canonical: "/support/" } };

type Faq = { question: string; answer: ReactNode };
const groups: { title: string; questions: Faq[] }[] = [
  {
    title: "Sizing & product care",
    questions: [
      { question: "How do I choose my size?", answer: <>Open the size guide on the product page to compare your body measurements with the relevant chart. Check the fit notes and model details too. If you’re unsure, <Link href="/contact">contact us</Link> and we’ll help you choose.</> },
      { question: "Do all IGNYTE products fit the same way?", answer: "Fit varies by style, fabric and intended use. Check each product page for its fit guidance, including whether it runs true to size, small or large." },
      ...(firstFitReassuranceVisible ? [{ question: "What if my first IGNYTE purchase doesn't fit?", answer: <>The IGNYTE Fit Guarantee™: A better fit, at no extra cost. New to IGNYTE? One complimentary size exchange request for eligible full-price items on your first order. Terms apply. <Link href="/ignyte-fit-guarantee/">See how it works</Link> and request an exchange through the returns form. {!firstFitPublic && "The programme is currently a development preview and is not accepting requests."}</> }] : []),
      { question: "How should I wash my activewear?", answer: "Wash inside out at 30°C on a gentle cycle with similar colours and a mild detergent. Avoid fabric softener and bleach, then air dry in the shade. Do not tumble dry, iron or dry clean. Always follow your garment’s care label." },
    ],
  },
  {
    title: "Orders & payment",
    questions: [
      { question: "Can I check out without an account?", answer: "Yes. Submit an Australian delivery address and email at checkout. Guest order details remain accessible from the same browser." },
      { question: "Is payment taken at checkout?", answer: "Yes. Checkout shows your total, including delivery, before opening secure Stripe payment options. Your order is confirmed only after payment succeeds." },
      { question: "Can I change or cancel my order?", answer: <>Email <a href="mailto:support@ignyteactive.com">support@ignyteactive.com</a> as soon as possible with your order number and the change you’d like to make. The team will confirm what is possible based on your order’s status.</> },
      { question: "Which payment methods do you accept?", answer: "You can pay online through secure Stripe Checkout. The available card and other payment options are shown there and may vary by order or device." },
      { question: "I haven’t received my order confirmation. What should I do?", answer: <>We email your order confirmation after your payment is confirmed. Check your junk or spam folder first. Signed-in customers can check <Link href="/account/">Your Account</Link>; guest customers can reopen the order link in the same browser. If you still need help, email <a href="mailto:support@ignyteactive.com">support@ignyteactive.com</a> with your order number and the email address used at checkout.</> },
      { question: "Can I see my order?", answer: "Signed-in customers can view order history and details in Your Account. Guest customers can open the order link shown after checkout in the same browser." },
    ],
  },
  {
    title: "Shipping & returns",
    questions: [
      { question: "Where do you deliver?", answer: "We currently deliver within Australia. Delivery is AU$15 on orders under AU$100 after discounts, and free on orders of AU$100 or more. Your charge appears at checkout." },
      { question: "Do you offer free shipping?", answer: <>Yes. Australian orders of AU$100 or more after discounts receive free shipping. See the shipping information on our <Link href="/returns">Returns page</Link>.</> },
      { question: "When will my order arrive?", answer: "Delivery times depend on your location and shipping method. Estimated dispatch and delivery times have not yet been confirmed with our fulfilment partner; contact us if you need an update on an order." },
      { question: "How do I return an item?", answer: <>For change-of-mind returns, eligible full-price items must arrive at our warehouse within 30 days of purchase. You pay return postage. <Link href="/returns/submit/">Submit a return request</Link> before sending anything back. Sale merchandise is final sale for change-of-mind returns. Read the <Link href="/returns">Returns Policy</Link> for full conditions. Faulty-item rights under Australian Consumer Law are separate.</> },
      { question: "What if I receive an incorrect or faulty item?", answer: <>Email <a href="mailto:support@ignyteactive.com">support@ignyteactive.com</a> with your order number, a description of the issue and clear photos where relevant. We’ll review the details and help with the next steps.</> },
    ],
  },
];

export default function SupportPage() {
  return <main className="support-page section-wrap">
    <div className="breadcrumb"><Link href="/">HOME</Link><span>/</span><span>SUPPORT</span></div>
    <span className="eyebrow">IGNYTE / HELP</span><h1>SUPPORT<span>.</span></h1>
    <p>Answers to common questions about shopping with Ignyte.</p>
    {groups.map(group => <section key={group.title} aria-label={group.title}><h2>{group.title.toUpperCase()}</h2><div className="support-faq">{group.questions.map(({ question, answer }) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div></section>)}
    <div className="support-card"><h2>Need more help?</h2><p>Visit our <Link href="/contact">Contact page</Link> to send us a message.</p></div>
  </main>;
}
