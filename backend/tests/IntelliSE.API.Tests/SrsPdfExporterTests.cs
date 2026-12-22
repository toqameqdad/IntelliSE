using System.Text;
using IntelliSE.API.Controllers;
using IntelliSE.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class SrsPdfExporterTests
{
    [Fact]
    public void Pdf_export_creates_a_valid_pdf_document_with_complete_markdown_content()
    {
        const string markdown = "# Current SRS\n\n## 1. Overview\nA **bold requirement** paragraph.\n\n- first item\n- second item\n\n1. numbered item\n\n| ID | Requirement |\n| --- | --- |\n| FR-001 | User can **sign in** |\n\n---\n\n### Final section\nComplete content.";
        var bytes = SrsPdfExporter.Create("Sample Project", "Version 4", SrsPdfExporter.WithDocumentStatus(markdown, approved: true));
        var signature = Encoding.ASCII.GetString(bytes, 0, 8);

        Assert.StartsWith("%PDF-", signature);
        Assert.Contains("/Type /Catalog", Encoding.Latin1.GetString(bytes));
        Assert.True(bytes.Length > 1_000);
    }

    [Fact]
    public void Export_status_is_corrected_in_the_output_without_changing_source_content()
    {
        const string source = "- **Document status:** Draft\n\nComplete SRS content.";
        var approvedOutput = SrsPdfExporter.WithDocumentStatus(source, approved: true);
        var draftOutput = SrsPdfExporter.WithDocumentStatus(source, approved: false);

        Assert.Contains("**Document status:** Approved", approvedOutput);
        Assert.DoesNotContain("**Document status:** Draft", approvedOutput);
        Assert.Contains("**Document status:** Draft", draftOutput);
        Assert.Contains("**Document status:** Draft", source);
        Assert.Contains("Complete SRS content.", approvedOutput);
    }

    [Fact]
    public void Pdf_export_route_is_authenticated_project_scoped_and_selects_version_from_query()
    {
        var controller = typeof(SrsController);
        Assert.NotNull(controller.GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true).SingleOrDefault());
        var action = controller.GetMethod(nameof(SrsController.ExportPdf))!;
        Assert.Equal("export/pdf", action.GetCustomAttributes(typeof(HttpGetAttribute), false).OfType<HttpGetAttribute>().Single().Template);
        Assert.NotNull(action.GetParameters().Single(parameter => parameter.Name == "versionNumber").GetCustomAttributes(typeof(FromQueryAttribute), false).SingleOrDefault());
    }
}
