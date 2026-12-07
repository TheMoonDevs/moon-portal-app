import { signatoryFor } from '@/lib/agreements/signers';
import { introCourseLinks } from '@/lib/courses/server';
import { db } from '@/lib/mongodb/db-client';
import { type Onboarding, ONBOARDING_STEP } from '@/models/onboarding';
import type { Company } from '@/models/workspace';

import { AGREEMENT_ROUND, OFFER_DOCS } from './meta';
import {
  contactFor,
  currentRound,
  JOIN_TOKEN_PATTERN,
  nameFromEmail,
  roundSigned,
} from './server';

/** The onboarding behind a /join link. */
export async function onboardingByToken(
  token: string,
): Promise<Onboarding | null> {
  if (!JOIN_TOKEN_PATTERN.test(token)) return null;
  return db.onboarding.findFirst({ where: { token } });
}

/** What the hire may see on their /join page. */
export async function joinState(onboarding: Onboarding, origin: string) {
  const company: Company | null = await db.company.findFirst({
    where: { id: onboarding.companyId },
  });
  const contact = await contactFor(onboarding);
  const user = onboarding.userId
    ? await db.user.findFirst({
        where: { id: onboarding.userId },
        select: { avatar: true },
      })
    : null;
  const hasAccess =
    onboarding.step === ONBOARDING_STEP.TRIAL ||
    onboarding.step === ONBOARDING_STEP.OFFER ||
    onboarding.step === ONBOARDING_STEP.HIRED;
  // The intro courses that are ready (Portal 101, AI 101).
  const courses = hasAccess
    ? (
        await introCourseLinks(
          onboarding.companyId,
          onboarding.createdById,
          origin,
        )
      )
        .filter((c) => c.url)
        .map((c) => ({ key: c.key, title: c.title, url: c.url! }))
    : [];
  // Whoever runs the onboarding, an owner signs the agreements.
  const signatory = await signatoryFor(onboarding.companyId);
  const round = currentRound(onboarding);
  const name = onboarding.details?.preferredName || onboarding.name;
  return {
    token: onboarding.token,
    step: onboarding.step,
    // Started from an email only: no name until they fill in the form.
    firstName:
      !onboarding.details && onboarding.name === nameFromEmail(onboarding.email)
        ? 'there'
        : name.trim().split(/\s+/)[0] || name,
    name: onboarding.name,
    /** False when onboarding started from an email only. */
    nameKnown:
      !!onboarding.details ||
      onboarding.name !== nameFromEmail(onboarding.email),
    email: onboarding.email,
    companyName: onboarding.terms?.companyName || company?.name || 'The team',
    companyLogo: (company?.logo as string | null) ?? null,
    role: onboarding.terms?.role ?? null,
    hireType: onboarding.terms?.hireType ?? null,
    contact: {
      name: contact.name,
      email: contact.email,
      phone: contact.phone,
      role: contact.role,
    },
    /**
     * The owner who signs the agreements for the company, when that is
     * someone other than the person running the onboarding.
     */
    companySigner:
      signatory && signatory.id !== contact.id ? signatory.name : null,
    legalName: onboarding.details?.legalName ?? null,
    signInEmail: onboarding.details?.signInEmail ?? null,
    avatar: (user?.avatar as string | null) ?? null,
    /** Documents waiting for a signature now, in order. */
    toSign: onboarding.documents
      .filter((d) => round.includes(d.kind))
      .map((d) => ({
        id: d.id,
        kind: d.kind,
        title: d.title,
        body: d.body,
        signature: d.signature
          ? { name: d.signature.name, at: d.signature.at }
          : null,
      })),
    /** Signed copies from earlier rounds. */
    signed: onboarding.documents
      .filter((d) => d.signature && !round.includes(d.kind))
      .map((d) => ({
        id: d.id,
        kind: d.kind,
        title: d.title,
        body: d.body,
        signature: { name: d.signature!.name, at: d.signature!.at },
      })),
    waitingOnTeam:
      onboarding.step === ONBOARDING_STEP.AGREEMENTS &&
      !onboarding.documents.some((d) => AGREEMENT_ROUND.includes(d.kind)),
    /** They signed this round; the company hasn't countersigned yet. */
    waitingOnCompany:
      currentRound(onboarding).length > 0 &&
      roundSigned(onboarding, 'hire') &&
      !roundSigned(onboarding, 'both'),
    withoutAgreements: !!onboarding.withoutAgreements,
    hasOffer: onboarding.documents.some((d) => OFFER_DOCS.includes(d.kind)),
    trialStartsOn: onboarding.trialStartsOn ?? null,
    trialEndsOn: onboarding.trialEndsOn ?? null,
    loginUrl: hasAccess ? `${origin}/login` : null,
    courses,
  };
}

export type JoinState = Awaited<ReturnType<typeof joinState>>;
