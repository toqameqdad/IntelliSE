using System.IO.Compression;
using System.Text;
using System.Xml.Linq;
using IntelliSE.API.Controllers;
using IntelliSE.API.Services;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class SrsDocxExporterTests
{
    private const string W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    [Fact]
    public void Export_creates_a_valid_word_package_with_formatted_complete_markdown()
    {
        const string markdown = "# Current SRS\n\n## 1. Overview\nA **bold requirement** paragraph.\n\n- first item\n- second item\n\n1. numbered item\n\n| ID | Requirement |\n| --- | --- |\n| FR-001 | User can **sign in** |\n\n---\n\n### Final section\nComplete content.";
        var bytes = SrsDocxExporter.Create("Sample Project", "Version 4", markdown);
        Assert.StartsWith("PK", Encoding.ASCII.GetString(bytes, 0, 2));
        using var archive = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
        var names = archive.Entries.Select(entry => entry.FullName).ToHashSet(StringComparer.Ordinal);
        Assert.Contains("[Content_Types].xml", names);
        Assert.Contains("_rels/.rels", names);
        Assert.Contains("word/document.xml", names);
        Assert.Contains("word/styles.xml", names);
        Assert.Contains("word/numbering.xml", names);
        Assert.Contains("word/footer1.xml", names);

        var document = ReadXml(archive, "word/document.xml");
        var allText = string.Concat(document.Descendants(XName.Get("t", W)).Select(node => node.Value));
        Assert.Contains("Sample Project", allText);
        Assert.Contains("Version 4", allText);
        Assert.Contains("Complete content.", allText);
        Assert.Contains("A bold requirement paragraph.", allText);
        Assert.DoesNotContain("**bold requirement**", allText);
        Assert.Contains(document.Descendants(XName.Get("pStyle", W)), node => (string?)node.Attribute(XName.Get("val", W)) == "Heading1");
        Assert.Contains(document.Descendants(XName.Get("pStyle", W)), node => (string?)node.Attribute(XName.Get("val", W)) == "Heading2");
        Assert.Contains(document.Descendants(XName.Get("b", W)), node => node.Parent?.Name == XName.Get("rPr", W));
        Assert.Contains(document.Descendants(XName.Get("numPr", W)), _ => true);
        Assert.Contains(document.Descendants(XName.Get("tbl", W)), _ => true);
        var footer = ReadXml(archive, "word/footer1.xml");
        Assert.Contains(footer.Descendants(XName.Get("fldSimple", W)), node => ((string?)node.Attribute(XName.Get("instr", W)))?.Contains("PAGE", StringComparison.Ordinal) == true);
    }

    [Fact]
    public void Docx_export_route_is_authenticated_and_project_scoped()
    {
        var controller = typeof(SrsController);
        Assert.NotNull(controller.GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), inherit: true).SingleOrDefault());
        var action = controller.GetMethod(nameof(SrsController.ExportDocx))!;
        Assert.Equal("export/docx", action.GetCustomAttributes(typeof(HttpGetAttribute), false).OfType<HttpGetAttribute>().Single().Template);
        Assert.NotNull(action.GetParameters().Single(parameter => parameter.Name == "versionNumber").GetCustomAttributes(typeof(FromQueryAttribute), false).SingleOrDefault());
    }

    private static XDocument ReadXml(ZipArchive archive, string name)
    {
        using var stream = archive.GetEntry(name)!.Open();
        return XDocument.Load(stream);
    }
}
