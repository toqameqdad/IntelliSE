using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace IntelliSE.API.Services;

/// <summary>Builds a self-contained OOXML Word document from an SRS Markdown source.</summary>
public static class SrsDocxExporter
{
    private static readonly XNamespace W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    private static readonly XNamespace R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

    public static byte[] Create(string projectName, string versionLabel, string markdown)
    {
        using var output = new MemoryStream();
        using (var archive = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            Add(archive, "[Content_Types].xml", ContentTypes());
            Add(archive, "_rels/.rels", PackageRelationships());
            Add(archive, "word/document.xml", Document(projectName, versionLabel, markdown));
            Add(archive, "word/_rels/document.xml.rels", DocumentRelationships());
            Add(archive, "word/styles.xml", Styles());
            Add(archive, "word/numbering.xml", Numbering());
            Add(archive, "word/footer1.xml", Footer());
        }
        return output.ToArray();
    }

    private static XElement Document(string projectName, string versionLabel, string markdown)
    {
        var body = new List<XElement>
        {
            Paragraph(projectName, "Title"),
            Paragraph("Software Requirements Specification", "Subtitle"),
            Paragraph($"Document version: {versionLabel}", "Metadata"),
            Paragraph($"Project: {projectName}", "Metadata"),
            Paragraph(string.Empty, "Normal")
        };
        body.AddRange(ParseMarkdown(markdown));
        body.Add(new XElement(W + "sectPr",
            new XElement(W + "footerReference", new XAttribute(W + "type", "default"), new XAttribute(R + "id", "rId3")),
            new XElement(W + "pgSz", new XAttribute(W + "w", "12240"), new XAttribute(W + "h", "15840")),
            new XElement(W + "pgMar", new XAttribute(W + "top", "1440"), new XAttribute(W + "right", "1260"), new XAttribute(W + "bottom", "1440"), new XAttribute(W + "left", "1260"), new XAttribute(W + "header", "720"), new XAttribute(W + "footer", "720"), new XAttribute(W + "gutter", "0"))));
        return new XElement(W + "document", new XAttribute(XNamespace.Xmlns + "w", W), new XAttribute(XNamespace.Xmlns + "r", R), new XElement(W + "body", body));
    }

    private static IEnumerable<XElement> ParseMarkdown(string markdown)
    {
        var lines = (markdown ?? string.Empty).Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        var result = new List<XElement>();
        var paragraph = new List<string>();
        var table = new List<string>();
        string? listType = null;
        void FlushParagraph()
        {
            if (paragraph.Count == 0) return;
            result.Add(Paragraph(string.Join(" ", paragraph), "Normal")); paragraph.Clear();
        }
        void FlushTable()
        {
            if (table.Count == 0) return;
            var rows = table.Where(x => !Regex.IsMatch(x, @"^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$"))
                .Select(SplitCells).ToList();
            if (rows.Count > 0) result.Add(Table(rows));
            table.Clear();
        }
        void FlushList() => listType = null;

        foreach (var raw in lines)
        {
            var line = raw.Trim();
            if (line.Contains('|') && Regex.IsMatch(line, @"^\|?.+\|.+\|?$"))
            {
                FlushParagraph(); FlushList(); table.Add(line); continue;
            }
            FlushTable();
            var heading = Regex.Match(line, @"^(#{1,6})\s+(.+?)\s*#*$");
            if (heading.Success)
            {
                FlushParagraph(); FlushList();
                var level = Math.Min(3, heading.Groups[1].Value.Length);
                result.Add(Paragraph(heading.Groups[2].Value, $"Heading{level}"));
                continue;
            }
            if (Regex.IsMatch(line, @"^(---+|\*\*\*+|___+)$"))
            {
                FlushParagraph(); FlushList(); result.Add(Divider()); continue;
            }
            var bullet = Regex.Match(line, @"^[-*+]\s+(.+)$");
            var numbered = Regex.Match(line, @"^\d+[.)]\s+(.+)$");
            if (bullet.Success || numbered.Success)
            {
                FlushParagraph();
                var nextType = bullet.Success ? "bullet" : "number";
                if (listType != nextType) listType = nextType;
                result.Add(ListParagraph((bullet.Success ? bullet : numbered).Groups[1].Value, nextType));
                continue;
            }
            FlushList();
            if (line.Length == 0) FlushParagraph(); else paragraph.Add(line);
        }
        FlushTable(); FlushParagraph();
        return result;
    }

    private static List<string> SplitCells(string row) => row.Trim().Trim('|').Split('|').Select(cell => cell.Trim()).ToList();

    private static XElement Table(IReadOnlyList<List<string>> rows)
    {
        var columnCount = Math.Max(1, rows.Max(row => row.Count));
        var tableRows = rows.Select((row, rowIndex) => new XElement(W + "tr",
            Enumerable.Range(0, columnCount).Select(column =>
            {
                var cell = new XElement(W + "tc",
                    new XElement(W + "tcPr", new XElement(W + "tcW", new XAttribute(W + "w", "2600"), new XAttribute(W + "type", "dxa"))),
                    Paragraph(column < row.Count ? row[column] : string.Empty, "Normal"));
                if (rowIndex == 0) cell.Element(W + "tcPr")!.Add(new XElement(W + "shd", new XAttribute(W + "fill", "EEE7F5")));
                return cell;
            })));
        return new XElement(W + "tbl",
            new XElement(W + "tblPr", new XElement(W + "tblStyle", new XAttribute(W + "val", "TableGrid")), new XElement(W + "tblW", new XAttribute(W + "w", "0"), new XAttribute(W + "type", "auto")), new XElement(W + "tblBorders",
                Border("top"), Border("left"), Border("bottom"), Border("right"), Border("insideH"), Border("insideV"))),
            new XElement(W + "tblGrid", Enumerable.Range(0, columnCount).Select(_ => new XElement(W + "gridCol", new XAttribute(W + "w", "2600")))), tableRows);
    }

    private static XElement Border(string edge) => new(W + edge, new XAttribute(W + "val", "single"), new XAttribute(W + "sz", "4"), new XAttribute(W + "space", "0"), new XAttribute(W + "color", "D8CEE3"));

    private static XElement ListParagraph(string text, string kind) => new(W + "p",
        new XElement(W + "pPr", new XElement(W + "numPr", new XElement(W + "ilvl", new XAttribute(W + "val", "0")), new XElement(W + "numId", new XAttribute(W + "val", kind == "bullet" ? "1" : "2"))), new XElement(W + "spacing", new XAttribute(W + "after", "100"))),
        InlineRuns(text));

    private static XElement Divider() => new(W + "p", new XElement(W + "pPr", new XElement(W + "pBdr", new XElement(W + "bottom", new XAttribute(W + "val", "single"), new XAttribute(W + "sz", "6"), new XAttribute(W + "space", "8"), new XAttribute(W + "color", "BDA8D4")))));

    private static XElement Paragraph(string text, string style) => new(W + "p",
        new XElement(W + "pPr", new XElement(W + "pStyle", new XAttribute(W + "val", style)), new XElement(W + "spacing", new XAttribute(W + "after", style.StartsWith("Heading", StringComparison.Ordinal) ? "180" : "140"), new XAttribute(W + "line", "300"), new XAttribute(W + "lineRule", "auto"))),
        InlineRuns(text));

    private static IEnumerable<XElement> InlineRuns(string source)
    {
        var pattern = new Regex(@"\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_|`(.+?)`");
        var at = 0;
        foreach (Match match in pattern.Matches(source))
        {
            if (match.Index > at) yield return Run(source[at..match.Index]);
            var bold = match.Groups[1].Success || match.Groups[2].Success;
            var code = match.Groups[5].Success;
            yield return Run(match.Groups.Cast<Group>().Skip(1).First(group => group.Success).Value, bold: bold, italic: !bold && !code, code: code);
            at = match.Index + match.Length;
        }
        if (at < source.Length) yield return Run(source[at..]);
        if (source.Length == 0) yield return Run(string.Empty);
    }

    private static XElement Run(string text, bool bold = false, bool italic = false, bool code = false)
    {
        var properties = new List<XElement>();
        if (bold) properties.Add(new XElement(W + "b"));
        if (italic) properties.Add(new XElement(W + "i"));
        if (code) properties.Add(new XElement(W + "rFonts", new XAttribute(W + "ascii", "Consolas"), new XAttribute(W + "hAnsi", "Consolas")));
        return new XElement(W + "r", properties.Count > 0 ? new object[] { new XElement(W + "rPr", properties), new XElement(W + "t", new XAttribute(XNamespace.Xml + "space", "preserve"), text) } : new object[] { new XElement(W + "t", new XAttribute(XNamespace.Xml + "space", "preserve"), text) });
    }

    private static XElement ContentTypes()
    {
        XNamespace ns = "http://schemas.openxmlformats.org/package/2006/content-types";
        return new XElement(ns + "Types",
            new XElement(ns + "Default", new XAttribute("Extension", "rels"), new XAttribute("ContentType", "application/vnd.openxmlformats-package.relationships+xml")),
            new XElement(ns + "Default", new XAttribute("Extension", "xml"), new XAttribute("ContentType", "application/xml")),
            new XElement(ns + "Override", new XAttribute("PartName", "/word/document.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml")),
            new XElement(ns + "Override", new XAttribute("PartName", "/word/styles.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml")),
            new XElement(ns + "Override", new XAttribute("PartName", "/word/numbering.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml")),
            new XElement(ns + "Override", new XAttribute("PartName", "/word/footer1.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml")));
    }

    private static XElement PackageRelationships()
    {
        XNamespace ns = "http://schemas.openxmlformats.org/package/2006/relationships";
        return new XElement(ns + "Relationships", new XElement(ns + "Relationship", new XAttribute("Id", "rId1"), new XAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"), new XAttribute("Target", "word/document.xml")));
    }

    private static XElement DocumentRelationships()
    {
        XNamespace ns = "http://schemas.openxmlformats.org/package/2006/relationships";
        return new XElement(ns + "Relationships",
            new XElement(ns + "Relationship", new XAttribute("Id", "rId1"), new XAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles"), new XAttribute("Target", "styles.xml")),
            new XElement(ns + "Relationship", new XAttribute("Id", "rId2"), new XAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering"), new XAttribute("Target", "numbering.xml")),
            new XElement(ns + "Relationship", new XAttribute("Id", "rId3"), new XAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer"), new XAttribute("Target", "footer1.xml")));
    }

    private static XElement Styles() => new(W + "styles", new XAttribute(XNamespace.Xmlns + "w", W),
        Style("Normal", "Normal", "Aptos", "22", "282430"), Style("Title", "Title", "Aptos Display", "36", "553879", bold: true), Style("Subtitle", "Subtitle", "Aptos", "24", "756785"), Style("Metadata", "Metadata", "Aptos", "20", "665779"),
        Style("Heading1", "Heading 1", "Aptos Display", "30", "553879", bold: true, outline: 0), Style("Heading2", "Heading 2", "Aptos Display", "26", "63488A", bold: true, outline: 1), Style("Heading3", "Heading 3", "Aptos", "23", "765CA0", bold: true, outline: 2),
        new XElement(W + "style", new XAttribute(W + "type", "table"), new XAttribute(W + "styleId", "TableGrid"), new XElement(W + "name", new XAttribute(W + "val", "Table Grid"))));

    private static XElement Style(string id, string name, string font, string size, string color, bool bold = false, int? outline = null)
    {
        var properties = new List<XElement> { new(W + "rPr", new XElement(W + "rFonts", new XAttribute(W + "ascii", font), new XAttribute(W + "hAnsi", font)), new XElement(W + "color", new XAttribute(W + "val", color)), new XElement(W + "sz", new XAttribute(W + "val", size))) };
        if (bold) properties[0].Add(new XElement(W + "b"));
        if (outline.HasValue) { properties.Add(new XElement(W + "pPr", new XElement(W + "keepNext"), new XElement(W + "outlineLvl", new XAttribute(W + "val", outline.Value)))); }
        return new XElement(W + "style", new XAttribute(W + "type", "paragraph"), new XAttribute(W + "styleId", id), new XElement(W + "name", new XAttribute(W + "val", name)), properties);
    }

    private static XElement Numbering() => new(W + "numbering", new XAttribute(XNamespace.Xmlns + "w", W),
        AbstractNumbering("0", "bullet", "•"), AbstractNumbering("1", "decimal", "%1."),
        new XElement(W + "num", new XAttribute(W + "numId", "1"), new XElement(W + "abstractNumId", new XAttribute(W + "val", "0"))),
        new XElement(W + "num", new XAttribute(W + "numId", "2"), new XElement(W + "abstractNumId", new XAttribute(W + "val", "1"))));

    private static XElement AbstractNumbering(string id, string format, string text) => new(W + "abstractNum",
        new XAttribute(W + "abstractNumId", id),
        new XElement(W + "multiLevelType", new XAttribute(W + "val", "singleLevel")),
        new XElement(W + "lvl", new XAttribute(W + "ilvl", "0"),
            new XElement(W + "start", new XAttribute(W + "val", "1")),
            new XElement(W + "numFmt", new XAttribute(W + "val", format)),
            new XElement(W + "lvlText", new XAttribute(W + "val", text)),
            new XElement(W + "lvlJc", new XAttribute(W + "val", "left")),
            new XElement(W + "pPr",
                new XElement(W + "tabs", new XElement(W + "tab", new XAttribute(W + "val", "num"), new XAttribute(W + "pos", "720"))),
                new XElement(W + "ind", new XAttribute(W + "left", "720"), new XAttribute(W + "hanging", "360")))));

    private static XElement Footer() => new(W + "ftr", new XAttribute(XNamespace.Xmlns + "w", W), new XElement(W + "p", new XElement(W + "pPr", new XElement(W + "jc", new XAttribute(W + "val", "center"))),
        Run("IntelliSE · SRS  |  Page "), new XElement(W + "fldSimple", new XAttribute(W + "instr", "PAGE"), new XElement(W + "r", new XElement(W + "t", "1")))));

    private static void Add(ZipArchive archive, string path, XElement xml)
    {
        var entry = archive.CreateEntry(path, CompressionLevel.Optimal);
        using var stream = entry.Open();
        xml.Save(stream, SaveOptions.DisableFormatting);
    }
}
