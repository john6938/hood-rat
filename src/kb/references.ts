/**
 * Bibliography. Every entry is marked `checked: false` until the project lead
 * has verified it against the original publication; the interface shows
 * unchecked entries as "to verify". Add entries here and cite them by key.
 */
export interface Reference {
  key: string;
  authors: string;
  year: number | string;
  title: string;
  venue: string;
  doi?: string;
  url?: string;
  note?: string;
  checked: boolean;
}

const R = (r: Omit<Reference, 'checked'> & { checked?: boolean }): Reference => ({ checked: false, ...r });

export const REFERENCES: Record<string, Reference> = Object.fromEntries([
  R({ key: 'aitken2004', authors: 'Aitken, C. G. G., & Lucy, D.', year: 2004, title: 'Evaluation of trace evidence in the form of multivariate data', venue: 'Journal of the Royal Statistical Society: Series C (Applied Statistics), 53(1), 109–122' }),
  R({ key: 'aitken2004book', authors: 'Aitken, C. G. G., & Taroni, F.', year: 2004, title: 'Statistics and the evaluation of evidence for forensic scientists (2nd ed.)', venue: 'Wiley' }),
  R({ key: 'bolck2015', authors: 'Bolck, A., Ni, H., & Lopatka, M.', year: 2015, title: 'Evaluating score- and feature-based likelihood ratio models for multivariate continuous data: Applied to forensic MDMA comparison', venue: 'Law, Probability and Risk, 14(3), 243–266' }),
  R({ key: 'brummer2006', authors: 'Brümmer, N., & du Preez, J.', year: 2006, title: 'Application-independent evaluation of speaker detection', venue: 'Computer Speech & Language, 20(2–3), 230–275', doi: '10.1016/j.csl.2005.08.001' }),
  R({ key: 'burrows2002', authors: 'Burrows, J.', year: 2002, title: "'Delta': A measure of stylistic difference and a guide to likely authorship", venue: 'Literary and Linguistic Computing, 17(3), 267–287', doi: '10.1093/llc/17.3.267' }),
  R({ key: 'carne2020', authors: 'Carne, M., & Ishihara, S.', year: 2020, title: 'Feature-based forensic text comparison using a Poisson model for likelihood ratio estimation', venue: 'Proceedings of the 18th Annual Workshop of the Australasian Language Technology Association (ALTA 2020), 32–42' }),
  R({ key: 'enfsi2015', authors: 'ENFSI', year: 2015, title: 'ENFSI guideline for evaluative reporting in forensic science', venue: 'European Network of Forensic Science Institutes' }),
  R({ key: 'evett1998', authors: 'Evett, I. W.', year: 1998, title: 'Towards a uniform framework for reporting opinions in forensic science casework', venue: 'Science & Justice, 38(3), 198–202' }),
  R({ key: 'evert2017', authors: 'Evert, S., Proisl, T., Jannidis, F., Reger, I., Pielström, S., Schöch, C., & Vitt, T.', year: 2017, title: 'Understanding and explaining Delta measures for authorship attribution', venue: 'Digital Scholarship in the Humanities, 32(suppl. 2), ii4–ii16' }),
  R({ key: 'fawcett2006', authors: 'Fawcett, T.', year: 2006, title: 'An introduction to ROC analysis', venue: 'Pattern Recognition Letters, 27(8), 861–874', doi: '10.1016/j.patrec.2005.10.010' }),
  R({ key: 'grant2022', authors: 'Grant, T.', year: 2022, title: 'The idea of progress in forensic authorship analysis', venue: 'Cambridge University Press (Elements in Forensic Linguistics)' }),
  R({ key: 'ishihara2014', authors: 'Ishihara, S.', year: 2014, title: 'A likelihood ratio-based evaluation of strength of authorship attribution evidence in SMS messages using N-grams', venue: 'International Journal of Speech, Language and the Law, 21(1), 23–49' }),
  R({ key: 'ishihara2017', authors: 'Ishihara, S.', year: 2017, title: 'Strength of linguistic text evidence: A fused forensic text comparison system', venue: 'Forensic Science International, 278, 184–197' }),
  R({ key: 'ishihara2021', authors: 'Ishihara, S.', year: 2021, title: 'Score-based likelihood ratios for linguistic text evidence with a bag-of-words model', venue: 'Forensic Science International, 327, 110980' }),
  R({ key: 'klimt2004', authors: 'Klimt, B., & Yang, Y.', year: 2004, title: 'The Enron corpus: A new dataset for email classification research', venue: 'Machine Learning: ECML 2004 (Lecture Notes in Computer Science 3201), 217–226', doi: '10.1007/978-3-540-30115-8_22' }),
  R({ key: 'marquis2016', authors: 'Marquis, R., Biedermann, A., Cadola, L., Champod, C., Gueissaz, L., Massonnet, G., Mazzella, W. D., Taroni, F., & Hicks, T.', year: 2016, title: 'Discussion on how to implement a verbal scale in a forensic laboratory: Benefits, pitfalls and suggestions to avoid misunderstandings', venue: 'Science & Justice, 56(5), 364–370' }),
  R({ key: 'martin1997', authors: 'Martin, A., Doddington, G., Kamm, T., Ordowski, M., & Przybocki, M.', year: 1997, title: 'The DET curve in assessment of detection task performance', venue: 'Proceedings of Eurospeech 1997, 1895–1898' }),
  R({ key: 'martire2013', authors: 'Martire, K. A., Kemp, R. I., Watkins, I., Sayle, M. A., & Newell, B. R.', year: 2013, title: 'The expression and interpretation of uncertain forensic science evidence: Verbal equivalence, evidence strength, and the weak evidence effect', venue: 'Law and Human Behavior, 37(3), 197–207' }),
  R({ key: 'meuwly2017', authors: 'Meuwly, D., Ramos, D., & Haraksim, R.', year: 2017, title: 'A guideline for the validation of likelihood ratio methods used for forensic evidence evaluation', venue: 'Forensic Science International, 276, 142–153' }),
  R({ key: 'morrison2011', authors: 'Morrison, G. S.', year: 2011, title: 'Measuring the validity and reliability of forensic likelihood-ratio systems', venue: 'Science & Justice, 51(3), 91–98', doi: '10.1016/j.scijus.2011.03.002' }),
  R({ key: 'morrison2013', authors: 'Morrison, G. S.', year: 2013, title: 'Tutorial on logistic-regression calibration and fusion: Converting a score to a likelihood ratio', venue: 'Australian Journal of Forensic Sciences, 45(2), 173–197', doi: '10.1080/00450618.2012.733025' }),
  R({ key: 'morrison2016', authors: 'Morrison, G. S., & Enzinger, E.', year: 2016, title: 'What should a forensic practitioner’s likelihood ratio be?', venue: 'Science & Justice, 56(5), 374–379' }),
  R({ key: 'morrison2018', authors: 'Morrison, G. S., & Enzinger, E.', year: 2018, title: 'Score based procedures for the calculation of forensic likelihood ratios – Scores should take account of both similarity and typicality', venue: 'Science & Justice, 58(1), 47–58' }),
  R({ key: 'morrison2021', authors: 'Morrison, G. S., Enzinger, E., Hughes, V., Jessen, M., Meuwly, D., Neumann, C., Planting, S., Thompson, W. C., van der Vloed, D., Ypma, R. J. F., Zhang, C., Anonymous, A., & Anonymous, B.', year: 2021, title: 'Consensus on validation of forensic voice comparison', venue: 'Science & Justice, 61(3), 299–309' }),
  R({ key: 'morrison-verbal', authors: 'Morrison, G. S.', year: 'to confirm', title: 'Criticism of verbal expressions of likelihood ratios (publication to be confirmed with the author)', venue: '—', note: 'Placeholder: the summary of the criticism in Hood-rat is drafted from Morrison’s published position and must be checked with him.' }),
  R({ key: 'mosteller1964', authors: 'Mosteller, F., & Wallace, D. L.', year: 1964, title: 'Inference and disputed authorship: The Federalist', venue: 'Addison-Wesley' }),
  R({ key: 'nini2023', authors: 'Nini, A.', year: 2023, title: 'A theory of linguistic individuality for authorship analysis', venue: 'Cambridge University Press (Elements in Forensic Linguistics)' }),
  R({ key: 'nini2024', authors: 'Nini, A., Halvani, O., Graner, L., Gherardi, V., & Ishihara, S.', year: 2024, title: 'Authorship verification based on the likelihood ratio of grammar models', venue: 'arXiv preprint arXiv:2403.08462', url: 'https://arxiv.org/abs/2403.08462' }),
  R({ key: 'robertson2016', authors: 'Robertson, B., Vignaux, G. A., & Berger, C. E. H.', year: 2016, title: 'Interpreting evidence: Evaluating forensic science in the courtroom (2nd ed.)', venue: 'Wiley' }),
  R({ key: 'salton1988', authors: 'Salton, G., & Buckley, C.', year: 1988, title: 'Term-weighting approaches in automatic text retrieval', venue: 'Information Processing & Management, 24(5), 513–523', doi: '10.1016/0306-4573(88)90021-0' }),
  R({ key: 'silverman1986', authors: 'Silverman, B. W.', year: 1986, title: 'Density estimation for statistics and data analysis', venue: 'Chapman and Hall' }),
  R({ key: 'stamatatos2009', authors: 'Stamatatos, E.', year: 2009, title: 'A survey of modern authorship attribution methods', venue: 'Journal of the American Society for Information Science and Technology, 60(3), 538–556', doi: '10.1002/asi.21001' }),
  R({ key: 'stamatatos2017', authors: 'Stamatatos, E.', year: 2017, title: 'Authorship attribution using text distortion', venue: 'Proceedings of the 15th Conference of the European Chapter of the Association for Computational Linguistics (EACL), 1138–1149' }),
  R({ key: 'thompson1987', authors: 'Thompson, W. C., & Schumann, E. L.', year: 1987, title: "Interpretation of statistical evidence in criminal trials: The prosecutor's fallacy and the defense attorney's fallacy", venue: 'Law and Human Behavior, 11(3), 167–187', doi: '10.1007/BF01044641' }),
  R({ key: 'tippett1968', authors: 'Tippett, C. F., Emerson, V. J., Fereday, M. J., Lawton, F., Richardson, A., Jones, L. T., & Lampert, S. M.', year: 1968, title: 'The evidential value of the comparison of paint flakes from sources other than vehicles', venue: 'Journal of the Forensic Science Society, 8(2–3), 61–65' }),
  R({ key: 'zadrozny2002', authors: 'Zadrozny, B., & Elkan, C.', year: 2002, title: 'Transforming classifier scores into accurate multiclass probability estimates', venue: 'Proceedings of the 8th ACM SIGKDD International Conference on Knowledge Discovery and Data Mining, 694–699' }),
].map((r) => [r.key, r]));

export function formatReference(r: Reference): string {
  return `${r.authors} (${r.year}). ${r.title}. ${r.venue}.${r.doi ? ` https://doi.org/${r.doi}` : r.url ? ` ${r.url}` : ''}`;
}
