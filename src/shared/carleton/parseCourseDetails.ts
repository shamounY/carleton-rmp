export interface CourseDetails {
    crn: string;
    term: string;
    longTitle: string;
    description: string;
    prerequisites: string;
    precludes: string;
    restrictions: string[];
    sectionInfo: string;
}

const norm = (s: string | null | undefined) => (s ?? '').replace(/[\s ]+/g, ' ').trim();

/** Text of a cell with <br> converted to newlines. */
const linesOf = (cell: Element): string[] => {
    const clone = cell.cloneNode(true) as Element;
    clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    return (clone.textContent ?? '').split('\n').map(norm).filter(Boolean);
};

/**
 * Parses the `bwysched.p_display_course_s` page. The page is a table of label / value pairs
 * ("CRN:", "Long Title:", "Course Description:" ...).
 */
export const parseCourseDetails = (doc: ParentNode): CourseDetails => {
    const values = new Map<string, Element>();
    const restrictions: string[] = [];
    let lastLabel = '';
    for (const row of Array.from(doc.querySelectorAll('tr'))) {
        if (row.cells.length !== 2) continue;
        const label = norm(row.cells[0].textContent).replace(/:$/, '');
        const valueCell = row.cells[1];
        if (label) {
            lastLabel = label;
            if (!values.has(label)) values.set(label, valueCell);
        }
        if (/Restriction|Year in Program/i.test(label || lastLabel)) {
            const v = norm(valueCell.textContent);
            if (v && v !== '{None}') restrictions.push((label ? `${label}: ` : '') + v);
        }
    }
    const text = (label: string) => norm(values.get(label)?.textContent);

    const descLines = values.get('Course Description') ? linesOf(values.get('Course Description')!) : [];
    const descParts: string[] = [];
    let prerequisites = '';
    let precludes = '';
    for (const line of descLines) {
        if (/^Precludes additional credit/i.test(line)) precludes = line;
        else if (/^Prerequisite\(s\):/i.test(line)) prerequisites = line.replace(/^Prerequisite\(s\):\s*/i, '');
        else descParts.push(line);
    }
    return {
        crn: text('CRN'),
        term: text('Registration Term'),
        longTitle: text('Long Title'),
        description: descParts.join(' '),
        prerequisites,
        precludes,
        restrictions,
        sectionInfo: text('Section Information'),
    };
};
