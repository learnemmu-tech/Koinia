import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export function MarketingFaq({
  items,
}: {
  items: readonly { question: string; answer: string }[];
}) {
  return (
    <Accordion type="single" collapsible className="rounded-[10px] border border-border bg-card px-4 sm:px-6">
      {items.map((item, index) => (
        <AccordionItem key={item.question} value={`faq-${index}`} className="last:border-0">
          <AccordionTrigger className="min-h-touch text-left text-base font-medium">
            {item.question}
          </AccordionTrigger>
          <AccordionContent className="text-base leading-relaxed text-muted-foreground">
            {item.answer}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
