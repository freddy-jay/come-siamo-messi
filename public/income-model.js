// Pure calculations shared by the page, snapshot builder and tests.
export function compactShare([low, high], total) {
    const label = count => {
        const percent = count / total * 100;
        if (count > 0 && percent < 1)
            return "<1";
        if (percent > 99 && percent < 100)
            return ">99";
        return String(Math.round(percent));
    };
    if (low === high)
        return label(low);
    if (high / total * 100 < 1)
        return "<1*";
    return label(low) === label(high) ? `${label(low)}*` : "*";
}
export function locateIncome(bands, amount) {
    if (typeof amount !== "number" || !Number.isFinite(amount))
        throw new Error("Reddito non valido");
    const index = bands.findIndex(band => {
        if (band.lower === 0 && band.upper === 0)
            return amount === 0;
        if (band.lower === null)
            return amount < band.upper;
        if (band.upper === null)
            return amount > band.lower;
        if (band.upper === 0)
            return amount >= band.lower && amount < 0;
        return amount > band.lower && amount <= band.upper;
    });
    if (index < 0)
        throw new Error("Classe di reddito non disponibile");
    return index;
}
// A missing cell is not a zero. Its possible count is bounded by the residual
// between the published age total and the sum of known counts. If the selected
// set includes every missing cell, that residual belongs entirely to the set.
export function countBounds(group, indices) {
    const selected = new Set(indices);
    const known = group.counts.reduce((sum, value, i) => sum + (selected.has(i) ? value ?? 0 : 0), 0);
    const missing = group.counts.flatMap((value, i) => value === null ? [i] : []);
    const residual = group.total - group.counts.reduce((sum, value) => sum + (value ?? 0), 0);
    const included = missing.filter(i => selected.has(i)).length;
    return [known + (included && included === missing.length ? residual : 0), known + (included ? residual : 0)];
}
export function compareIncome(bands, group, amount) {
    const index = locateIncome(bands, amount);
    const indices = bands.map((_, i) => i);
    const below = countBounds(group, indices.filter(i => i < index));
    const above = countBounds(group, indices.filter(i => i > index));
    const belowInclusive = countBounds(group, indices.filter(i => i <= index));
    const aboveInclusive = countBounds(group, indices.filter(i => i >= index));
    // At an included boundary, the same band cannot contain values on the
    // other side of that boundary. Only the zero class is exact on both sides.
    const band = bands[index];
    return {
        index, total: group.total,
        below: [below[0], amount === band.lower ? below[1] : belowInclusive[1]],
        above: [above[0], amount === band.upper ? above[1] : aboveInclusive[1]],
        sameBand: countBounds(group, [index])
    };
}
export function nationalBounds(data, indices) {
    return data.groups.reduce((sum, group) => {
        const bounds = countBounds(group, indices);
        return [sum[0] + bounds[0], sum[1] + bounds[1]];
    }, [0, 0]);
}
export function nationalComparison(data, amount) {
    const results = data.groups.map(group => compareIncome(data.bands, group, amount));
    const sum = key => results.reduce((total, result) => [total[0] + result[key][0], total[1] + result[key][1]], [0, 0]);
    return { index: results[0].index, total: data.total, below: sum("below"), above: sum("above"), sameBand: sum("sameBand") };
}
