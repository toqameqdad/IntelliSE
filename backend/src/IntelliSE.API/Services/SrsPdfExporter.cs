using System.Text.RegularExpressions;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace IntelliSE.API.Services;

/// <summary>Creates a paginated, A4 PDF from the saved SRS Markdown source.</summary>
public static class SrsPdfExporter
{
    private static readonly Regex InlinePattern = new(@"\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_|`(.+?)`", RegexOptions.Compiled);

    public static byte[] Create(string projectName, string versionLabel, string markdown)
    {
        QuestPDF.Settings.License = LicenseType.Community;
        var blocks = Parse(markdown);
        using var output = new MemoryStream();
        Document.Create(document => document.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.MarginHorizontal(54);
            page.MarginTop(54);
            page.MarginBottom(48);
            page.DefaultTextStyle(style => style.FontFamily("Lato").FontSize(10).FontColor("282430").LineHeight(1.35f));
            page.Header().Element(container => ComposeHeader(container, projectName, versionLabel));
            page.Content().Column(column =>
            {
                column.Spacing(4);
                for (var index = 0; index < blocks.Count; index++)
                {
                    if (blocks[index] is Heading && TryGetHeadingGroup(blocks, index, out var group, out var lastIndex))
                    {
                        column.Item().ShowEntire().Column(groupColumn =>
                        {
                            groupColumn.Spacing(4);
                            foreach (var groupedBlock in group)
                                groupColumn.Item().Element(container => ComposeBlock(container, groupedBlock));
                        });
                        index = lastIndex;
                    }
                    else column.Item().Element(container => ComposeBlock(container, blocks[index]));
                }
            });
            page.Footer().PaddingTop(8).BorderTop(0.7f).BorderColor("D8CEE3").AlignCenter().Text(text =>
            {
                text.Span("IntelliSE · SRS  |  Page ").FontSize(8).FontColor("756785");
                text.CurrentPageNumber().FontSize(8).FontColor("756785");
                text.Span(" of ").FontSize(8).FontColor("756785");
                text.TotalPages().FontSize(8).FontColor("756785");
            });
        })).GeneratePdf(output);
        return output.ToArray();
    }

    public static string WithDocumentStatus(string markdown, bool approved)
    {
        var status = approved ? "Approved" : "Draft";
        return Regex.Replace(markdown ?? string.Empty,
            @"(?im)^(\s*[-*+]\s+)?(?:(?:\*\*|__)\s*)?Document status:(?:(?:\*\*|__)\s*)?\s*.*$",
            match => $"{match.Groups[1].Value}**Document status:** {status}");
    }

    private static void ComposeHeader(IContainer container, string projectName, string versionLabel)
    {
        container.Column(column =>
        {
            column.Item().Row(row =>
            {
                row.RelativeItem().Text(projectName).FontFamily("Lato").FontSize(9).Bold().FontColor("553879");
                row.ConstantItem(120).AlignRight().Text($"SRS · {versionLabel}").FontSize(9).FontColor("756785");
            });
            column.Item().PaddingTop(8).PaddingBottom(14).BorderBottom(1).BorderColor("CDBBDD");
        });
    }

    private static void ComposeBlock(IContainer container, Block block)
    {
        switch (block)
        {
            case Heading heading:
                var size = heading.Level == 1 ? 19 : heading.Level == 2 ? 14 : 11.5f;
                container.ShowEntire().PaddingTop(heading.Level == 1 ? 11 : 7).PaddingBottom(3).Column(column =>
                {
                    column.Item().Text(text => { text.Span(heading.Text).FontSize(size).Bold().FontColor(heading.Level == 1 ? "553879" : heading.Level == 2 ? "63488A" : "765CA0"); });
                    if (heading.Level <= 2) column.Item().PaddingTop(3).BorderBottom(heading.Level == 1 ? 0.9f : 0.5f).BorderColor("DED4E8");
                });
                break;
            case Paragraph paragraph:
                container.PaddingVertical(2).Text(text => AddInline(text, paragraph.Text));
                break;
            case ListItem item:
                container.PaddingLeft(14).PaddingVertical(1).Row(row =>
                {
                    row.ConstantItem(19).Text(item.Ordered ? $"{item.Number}." : "•").FontColor("63488A");
                    row.RelativeItem().Text(text => AddInline(text, item.Text));
                });
                break;
            case Table table:
                ComposeTable(container, table);
                break;
            case Divider:
                container.PaddingVertical(7).BorderBottom(0.8f).BorderColor("BDA8D4");
                break;
        }
    }

    private static void ComposeTable(IContainer container, Table table)
    {
        if (table.Rows.Count == 0) return;
        var columns = Math.Max(1, table.Rows.Max(row => row.Count));
        container.PaddingVertical(5).Table(layout =>
        {
            layout.ColumnsDefinition(definition =>
            {
                for (var i = 0; i < columns; i++) definition.RelativeColumn();
            });
            layout.Header(header =>
            {
                for (var i = 0; i < columns; i++)
                {
                    var value = i < table.Rows[0].Count ? table.Rows[0][i] : string.Empty;
                    header.Cell().Element(HeaderCell).Text(text => { AddInline(text, value, bold: true); });
                }
            });
            foreach (var row in table.Rows.Skip(1))
            for (var i = 0; i < columns; i++)
            {
                var value = i < row.Count ? row[i] : string.Empty;
                layout.Cell().Element(BodyCell).Text(text => { AddInline(text, value); });
            }
        });
    }

    private static IContainer HeaderCell(IContainer container) => container.Background("EEE7F5").Border(0.5f).BorderColor("D8CEE3").Padding(6);
    private static IContainer BodyCell(IContainer container) => container.Border(0.5f).BorderColor("D8CEE3").Padding(6);

    private static bool TryGetHeadingGroup(IReadOnlyList<Block> blocks, int start, out IReadOnlyList<Block> group, out int lastIndex)
    {
        var end = start;
        while (end + 1 < blocks.Count && blocks[end + 1] is Heading) end++;
        if (end + 1 < blocks.Count && blocks[end + 1] is Paragraph paragraph && paragraph.Text.Length <= 420)
        {
            end++;
        }
        else if (end + 1 < blocks.Count && blocks[end + 1] is ListItem item && item.Text.Length <= 420)
        {
            end++;
        }
        else
        {
            group = Array.Empty<Block>();
            lastIndex = start;
            return false;
        }
        group = blocks.Skip(start).Take(end - start + 1).ToArray();
        lastIndex = end;
        return true;
    }

    private static void AddInline(TextDescriptor text, string value, bool bold = false)
    {
        var offset = 0;
        foreach (Match match in InlinePattern.Matches(value))
        {
            if (match.Index > offset)
            {
                var plain = text.Span(value[offset..match.Index]);
                if (bold) plain.Bold();
            }
            var isBold = match.Groups[1].Success || match.Groups[2].Success;
            var isCode = match.Groups[5].Success;
            var content = match.Groups.Cast<Group>().Skip(1).First(group => group.Success).Value;
            var span = text.Span(content);
            if (bold || isBold) span.Bold();
            else if (isCode) span.FontFamily("Lato").FontSize(9).FontColor("553879");
            else span.Italic();
            offset = match.Index + match.Length;
        }
        if (offset < value.Length)
        {
            var plain = text.Span(value[offset..]);
            if (bold) plain.Bold();
        }
        if (value.Length == 0) text.Span(string.Empty);
    }

    private static List<Block> Parse(string markdown)
    {
        var lines = (markdown ?? string.Empty).Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        var blocks = new List<Block>();
        var paragraph = new List<string>();
        var tableRows = new List<string>();
        var orderedNumber = 0;
        void FlushParagraph()
        {
            if (paragraph.Count == 0) return;
            blocks.Add(new Paragraph(string.Join(" ", paragraph)));
            paragraph.Clear();
        }
        void FlushTable()
        {
            if (tableRows.Count == 0) return;
            var rows = tableRows.Where(row => !Regex.IsMatch(row, @"^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$"))
                .Select(SplitCells).ToList();
            if (rows.Count > 0) blocks.Add(new Table(rows));
            tableRows.Clear();
        }
        foreach (var raw in lines)
        {
            var line = raw.Trim();
            if (line.Contains('|') && Regex.IsMatch(line, @"^\|?.+\|.+\|?$"))
            {
                FlushParagraph();
                tableRows.Add(line);
                continue;
            }
            FlushTable();
            var heading = Regex.Match(line, @"^(#{1,6})\s+(.+?)\s*#*$");
            if (heading.Success)
            {
                FlushParagraph();
                blocks.Add(new Heading(Math.Min(3, heading.Groups[1].Value.Length), heading.Groups[2].Value));
                continue;
            }
            if (Regex.IsMatch(line, @"^(---+|\*\*\*+|___+)$"))
            {
                FlushParagraph();
                blocks.Add(new Divider());
                continue;
            }
            var bullet = Regex.Match(line, @"^[-*+]\s+(.+)$");
            var numbered = Regex.Match(line, @"^(\d+)[.)]\s+(.+)$");
            if (bullet.Success || numbered.Success)
            {
                FlushParagraph();
                var isOrdered = numbered.Success;
                var number = isOrdered ? int.Parse(numbered.Groups[1].Value) : ++orderedNumber;
                blocks.Add(new ListItem(isOrdered ? numbered.Groups[2].Value : bullet.Groups[1].Value, isOrdered, number));
                continue;
            }
            orderedNumber = 0;
            if (line.Length == 0) FlushParagraph();
            else paragraph.Add(line);
        }
        FlushTable();
        FlushParagraph();
        return blocks;
    }

    private static List<string> SplitCells(string row) => row.Trim().Trim('|').Split('|').Select(cell => cell.Trim()).ToList();

    private abstract record Block;
    private sealed record Heading(int Level, string Text) : Block;
    private sealed record Paragraph(string Text) : Block;
    private sealed record ListItem(string Text, bool Ordered, int Number) : Block;
    private sealed record Table(List<List<string>> Rows) : Block;
    private sealed record Divider : Block;
}
