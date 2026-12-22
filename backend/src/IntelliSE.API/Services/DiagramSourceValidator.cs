using System.Text.Json;

namespace IntelliSE.API.Services;

public static class DiagramSourceValidator
{
    public static bool ContextEntitiesAreGrounded(JsonElement result, string srsContent, string requirementsJson)
    {
        if (!result.TryGetProperty("externalEntities", out var entities) || entities.ValueKind != JsonValueKind.Array || entities.GetArrayLength() == 0) return false;
        var source = $"{srsContent}\n{requirementsJson}";
        foreach (var entity in entities.EnumerateArray())
        {
            if (!entity.TryGetProperty("name", out var nameValue)) return false;
            var name = nameValue.GetString()?.Trim();
            if (string.IsNullOrWhiteSpace(name) || !source.Contains(name, StringComparison.OrdinalIgnoreCase)) return false;
        }
        return true;
    }
}
