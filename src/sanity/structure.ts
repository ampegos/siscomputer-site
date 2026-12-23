import type { StructureBuilder, StructureResolver } from "sanity/structure";
import { services } from "../data/site";
import { addDays, athensEndOfDay, athensNow } from "../lib/hours";
import { apiVersion } from "./api";
import { noticeKinds } from "./kinds";
import { serviceDocumentId } from "./serviceIds";

/** Days before an offer's last day that it counts as ending soon. */
const ENDING_DAYS = 7;

type Check = { id: string; title: string; type: "post" | "offer"; filter: string };

const checks: Check[] = [
  {
    id: "drafts",
    title: "Άρθρα που περιμένουν έλεγχο",
    type: "post",
    // The Studio reads drafts under their published id; _originalId keeps the real one.
    filter: `_type == "post" && (_id in path("drafts.**") || string::startsWith(_originalId, "drafts."))`,
  },
  {
    id: "scheduled",
    title: "Άρθρα με μελλοντική ημερομηνία",
    type: "post",
    filter: `_type == "post" && dateTime(publishedAt) >= dateTime($endOfToday)`,
  },
  {
    id: "posts-photo",
    title: "Άρθρα χωρίς εικόνα ή περιγραφή εικόνας",
    type: "post",
    filter: `_type == "post" && (!defined(mainImage.asset) || coalesce(mainImage.alt, "") == "")`,
  },
  {
    id: "posts-service",
    title: "Άρθρα χωρίς σχετική υπηρεσία",
    type: "post",
    filter: `_type == "post" && !defined(relatedService) && !(kind in ${JSON.stringify(noticeKinds)})`,
  },
  {
    id: "ending",
    title: `Προσφορές που λήγουν σε ${ENDING_DAYS} ημέρες`,
    type: "offer",
    filter: `_type == "offer" && soldOut != true && validUntil >= $today && validUntil <= $soon`,
  },
  {
    id: "ended",
    title: "Προσφορές που έληξαν",
    type: "offer",
    filter: `_type == "offer" && validUntil < $today`,
  },
  {
    id: "incomplete",
    title: "Προσφορές χωρίς φωτογραφία ή περιγραφή",
    type: "offer",
    filter: `_type == "offer" && (!defined(image.asset) || coalesce(image.alt, "") == "" || !defined(description) || !defined(body))`,
  },
  {
    id: "sold-out",
    title: "Προσφορές που εξαντλήθηκαν",
    type: "offer",
    filter: `_type == "offer" && (soldOut == true || stock == 0)`,
  },
];

function attentionList(S: StructureBuilder) {
  return S.list()
    .id("attention")
    .title("Θέλουν προσοχή")
    .items(
      checks.map((check) =>
        S.listItem()
          .id(check.id)
          .title(check.title)
          .schemaType(check.type)
          // Built on opening, so that the dates are today's.
          .child(() => {
            const today = athensNow(new Date()).date;
            return S.documentList()
              .id(check.id)
              .title(check.title)
              .schemaType(check.type)
              .apiVersion(apiVersion)
              .filter(check.filter)
              .params({ today, soon: addDays(today, ENDING_DAYS), endOfToday: athensEndOfDay(today) })
              .initialValueTemplates([]);
          }),
      ),
    );
}

/** One fixed document per service, opened with the text the site shows now. */
function serviceList(S: StructureBuilder) {
  return S.list()
    .id("services")
    .title("Υπηρεσίες")
    .items(
      services.map((service) =>
        S.listItem()
          .id(service.id)
          .title(service.title)
          .schemaType("service")
          .child(
            S.document()
              .schemaType("service")
              .documentId(serviceDocumentId(service.id))
              .title(service.title)
              .initialValueTemplate("service-current", { id: service.id }),
          ),
      ),
    );
}

export const structure: StructureResolver = (S) =>
  S.list()
    .title("Περιεχόμενο")
    .items([
      S.listItem().id("attention").title("Θέλουν προσοχή").child(attentionList(S)),
      S.divider(),
      S.documentTypeListItem("post").title("Νέα και ανακοινώσεις"),
      S.documentTypeListItem("articleNote").title("Σημειώσεις για άρθρα"),
      S.documentTypeListItem("articleTopic").title("Θέματα για άρθρα"),
      S.documentTypeListItem("offer").title("Προσφορές"),
      S.documentTypeListItem("specialHours").title("Αργίες και έκτακτο ωράριο"),
      S.listItem().id("services").title("Υπηρεσίες και τιμές").child(serviceList(S)),
      S.listItem().singleton("shopSettings"),
    ]);
